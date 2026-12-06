// purpose:
// Configures the selected AI provider for project planning, code generation, and revisions.
// generateProject — plans a project, then generates up to five files sequentially.
// reviseProject — modifies an existing project using search/replace operations

//Key architecture decision: this file never touches the database. It only:
// Calls the LLM
// Runs the returned code through normalizeContent and validateAndFixCode
// Returns data to the caller

import { createGoogleGenerativeAI } from '@ai-sdk/google'
import { createOpenAICompatible } from '@ai-sdk/openai-compatible'
import { generateObject } from 'ai';   //The AI SDK function that calls an LLM and forces a JSON response matching a Zod schema.
import pMap from "p-map"; //"Promise map" — like map() but with a concurrency limit. Runs 6 tasks at once instead of all 11.
import { FileCodeSchema, FilePlanSchema, RevisionResultSchema } from './aiSchemas.js'; //The Zod shapes
import { buildFileCodeSystem, FILE_PLAN_SYSTEM, REVISE_SYSTEM } from './prompts.js'; //gets system prompts
import { normalizeContent } from './contentNormalizer.js';   // fixes double escaped strings
import { validateAndFixCode, validateRevisionContent } from './codeValidator.js';  //post generation fixes

const AI_PROVIDER = (process.env.AI_PROVIDER || "coarena").trim().toLowerCase();
const MODEL = AI_PROVIDER === "coarena"
    ? (process.env.COARENA_MODEL || "deepseek-v4-1-flash-1017")
    : (process.env.GEMINI_MODEL || "gemini-3.7-flash");
const MAX_CONCURRENCY = 1;
let modelCallQueue = Promise.resolve();

function serializeModelCall(call) {
    const result = modelCallQueue.then(call);
    modelCallQueue = result.catch(() => {});
    return result;
}

function isQuotaError(error) {
    return error?.status === 429 || error?.statusCode === 429 ||
        /quota|resource_exhausted|too many requests/i.test(error?.message || "");
}

function getModel() {
    if (AI_PROVIDER === "coarena") {
        const apiKey = process.env.COARENA_API_KEY?.trim();
        if (!apiKey || apiKey.startsWith("replace-with-")) {
            const error = new Error("Add COARENA_API_KEY to server/.env to enable website generation.");
            error.status = 503;
            throw error;
        }

        const coarena = createOpenAICompatible({
            name: "coarena",
            baseURL: "https://coarena.ai/api/v1",
            apiKey,
        });
        return coarena(MODEL);
    }

    if (AI_PROVIDER !== "gemini") {
        const error = new Error("AI_PROVIDER must be set to coarena or gemini in server/.env.");
        error.status = 500;
        throw error;
    }

    const apiKey = process.env.GEMINI_API_KEY?.trim();
    if (!apiKey || apiKey.startsWith("replace-with-")) {
        const error = new Error("Add GEMINI_API_KEY to server/.env to enable website generation.");
        error.status = 503;
        throw error;
    }

    return createGoogleGenerativeAI({ apiKey })(MODEL);
}

// Generate a single file's code. This is called by generateProject in Phase 2 once per file
//file — the plan entry: { path, description, exports, imports }
//alreadyGeneratedFiles — { path: code, ... } of files already written. Lets the AI match style/names.
async function generateSingleFile(file, allFiles, prompt, alreadyGeneratedFiles) {
    const system = buildFileCodeSystem(allFiles, alreadyGeneratedFiles);

    // Structure: 
    // Project: [user's original prompt]
    // Write the complete code for: /components/Hero.js
    // Purpose: Landing hero with headline and CTA
    const userMsg = `Project: ${prompt}\n\nWrite the complete code for: ${file.path}\nPurpose: ${file.description}`;

    console.log(`[AI] Creating file: ${file.path}...`);
    const { object } = await serializeModelCall(() => generateObject({
        model: getModel(),
        schema: FileCodeSchema, //SDK converts Zod schema to JSON schema and passes it as response.format
        system,
        prompt: userMsg,
        maxRetries: 0,
    }));

    let code = normalizeContent(object.code);

    if (code.trim().length === 0) {
        throw new Error("Generated code is empty after normalization");
    }

    // Apply post-generation validation and auto-fixing
    const validation = validateAndFixCode(code, file.path, { allPlannedFiles: allFiles });

    code = validation.code;

    if (validation.warnings.length > 0) {
        console.log(`[Validator] Code adjustments for ${file.path}:\n  - ${validation.warnings.join("\n  - ")}`);
    }

    console.log(`[AI] Created file: ${file.path} (${code.length} chars)`);
    return { path: file.path, code };  // returns the path and code. Any warnings are logged out but not returned
} 

// Generate project files: plan first, then build a compact file set in order.
// full generation pipeline. Returns { files, description }.
// callbacks is { onPlan, onFileStart, onFileComplete } — passed in 
// from projectController.runBackgroundGeneration so the controller can update the DB as things progress.
// Why two phases?
// Risk reduction — planning is one small call. If it fails, retry once, not 11 times.
// Deterministic structure — you get a fixed list of files to build.
// Better AI output — the LLM focuses on one job at a time: decide WHAT, then decide HOW.
// UI progress — you can show the user a plan instantly.
export async function generateProject(prompt, callbacks) {
    // Phase 1: Plan
    console.log(`[AI] Phase 1: Planning file structure for: "${prompt.slice(0, 80)}..."`);
    const { object: plan } = await serializeModelCall(() => generateObject({
        model: getModel(),
        schema: FilePlanSchema,
        system: FILE_PLAN_SYSTEM,
        prompt: `Plan a React website for: ${prompt}`,
        maxRetries: 0,
    }));

    // Guard: ensure plan.files is an array before mutating
    // if the AI returns garbage for files the next lines would throw. Gaurd replaces it with an empty string
    if (!Array.isArray(plan.files)) {
        plan.files = [];
    }

    // Keep a predictable free-tier request budget: the entry point and stylesheet
    // are mandatory, with at most three supporting components.
    const plannedApp = plan.files.find((file) => file.path === "/App.js") || {
        path: "/App.js",
        description: "Main application entry point and primary website experience",
        exports: "default App",
        imports: ["./styles.css"],
    };
    const plannedStyles = plan.files.find((file) => file.path === "/styles.css") || {
        path: "/styles.css",
        description: "Global styles, typography, and responsive rules",
        exports: "none",
        imports: [],
    };
    const supportingFiles = plan.files.filter((file) => file.path !== "/App.js" && file.path !== "/styles.css").slice(0, 3);
    plan.files = [plannedApp, plannedStyles, ...supportingFiles];

    //What the callback does (in projectController).
    //Updates DB: { status: "generating", filesPlanned: plan.files, name: plan.projectName }
    // Appends a chat message with the file list
    if (callbacks?.onPlan) {
        await callbacks.onPlan(plan);
    }

    console.log(`[AI] Phase 2: Generating ${plan.files.length} files sequentially: ${plan.files.map((f) => f.path).join(", ")}`);

    const files = {};
    let pendingFiles = plan.files.map((f) => ({ ...f }));  // let cause pendingFiles get reassignend in the loop below
    
    const maxRetryRounds = 0;

    for (let round = 0; round <= maxRetryRounds; round++) {
        if (pendingFiles.length === 0) break;

        if (round > 0) {
            console.log(
                `[AI] Retry round ${round}/${maxRetryRounds} for ${pendingFiles.length} failed files: ${pendingFiles.map((f) => f.path).join(", ")}`,
            );
        }
        // Files are processed one at a time to prevent request bursts.
        let quotaError = null;
        const results = await pMap(
            pendingFiles,
            async (file) => {
                if (quotaError) return { success: false, file, error: quotaError };
                try {
                    if (callbacks?.onFileStart) {
                        await callbacks.onFileStart(file.path); // DB update: { currentFile: path }
                    }

                    const singleResult = await generateSingleFile(file, plan.files, prompt, files); // the AI call

                    if (callbacks?.onFileComplete) {
                        await callbacks.onFileComplete(file.path, singleResult.code); //DB update: saves the file, adds to filesGenerated
                    }
                    return { success: true, file, result: singleResult };
                } catch (err) {
                    if (isQuotaError(err)) quotaError = err;
                    return { success: false, file, error: err };
                }
            },
            { concurrency: MAX_CONCURRENCY },
        );

        if (quotaError) throw quotaError;

        const failedFiles = [];
        for (const entry of results) {
            if (entry.success) {
                const { path, code } = entry.result;
                files[path.startsWith("/") ? path : "/" + path] = code;
            } else {
                console.warn(`[AI] File ${entry.file.path} failed in round ${round}: ${entry.error?.message || entry.error}`);
                failedFiles.push(entry.file);
            }
        }
        pendingFiles = failedFiles;
    }
   // Do not pretend a partial or placeholder build is complete. Let the UI offer a safe retry.
    if (pendingFiles.length > 0) {
        const failedPaths = pendingFiles.map((f) => f.path).join(", ");
        throw new Error(`Could not generate these files in one attempt: ${failedPaths}. Check the selected AI provider's limits and retry when available.`);
    }

    if (!files["/App.js"]) {
        throw new Error("AI did not generate /App.js entry point");
    }

    return {
        files,
        name: plan.projectName,
        description: plan.projectDescription,
        blueprint: {
            websiteType: plan.websiteType,
            targetAudience: plan.targetAudience,
            visualDirection: plan.visualDirection,
            keySections: plan.keySections,
        },
    };
}

// Purpose: modify an existing project based on a follow-up prompt. 
// Returns an array of file operations (create/update/delete) that the caller applies.
// manifest — list of current files [{ path, hash, size }, ...] — a summary without code
// relevantFiles — { path: code, ... } — full code of files the AI might need
// recentMessages — last few chat messages for context
export async function reviseProject(prompt, manifest = [], relevantFiles = {}, recentMessages = []) {
    const contextParts = [];

    contextParts.push("## Current Project Files (manifest)");
    contextParts.push("```");
    for (const f of manifest) {
        contextParts.push(`${f.path} (${f.hash}, ${f.size ?? 0}B)`);
    }
    contextParts.push("```");

    if (Object.keys(relevantFiles).length > 0) {
        contextParts.push("\n## File Contents (for reference)");
        for (const [path, content] of Object.entries(relevantFiles)) {
            contextParts.push(`\n### ${path}\n\`\`\`\n${content}\n\`\`\``);
        }
    }

    if (recentMessages.length > 0) {
        contextParts.push("\n## Recent Conversation");
        for (const msg of recentMessages.slice(-3)) {
            contextParts.push(`${msg.role}: ${msg.content}`);
        }
    }

    contextParts.push(`\n## Revision Request\n${prompt}`);

    console.log("[AI] Revising project...");

    const { object: rawParsed } = await serializeModelCall(() => generateObject({
        model: getModel(),
        schema: RevisionResultSchema,
        system: REVISE_SYSTEM,
        prompt: contextParts.join("\n"),
        maxRetries: 0,
    }));

    if (rawParsed && Array.isArray(rawParsed.operations)) {
        rawParsed.operations = rawParsed.operations.map((op) => {
            if (!op || typeof op !== "object") return op;

            const opStr = String(op.op || "").trim().toLowerCase();

            if (["create", "add", "new"].includes(opStr)) op.op = "create";
            else if (["update", "edit", "modify", "patch"].includes(opStr)) op.op = "update";
            else if (["delete", "remove", "del", "rm"].includes(opStr)) op.op = "delete";

            if (op.path && typeof op.path === "string" && !op.path.startsWith("/")) {
                op.path = "/" + op.path;
            }

            if (op.content) op.content = normalizeContent(op.content);
            if (op.search) op.search = normalizeContent(op.search);
            if (op.replace) op.replace = normalizeContent(op.replace);

            if (op.op === "create" && op.content) {
                const validation = validateRevisionContent(op.content, op.path, "create");
                op.content = validation.content;
                if (validation.warnings.length > 0) {
                    console.log(`[Validator] Revision Create adjustments for ${op.path}:\n  - ${validation.warnings.join("\n  - ")}`);
                }
            } else if (op.op === "update" && op.replace) {
                const validation = validateRevisionContent(op.replace, op.path, "update");
                op.replace = validation.content;
                if (validation.warnings.length > 0) {
                    console.log(`[Validator] Revision Update adjustments for ${op.path}:\n  - ${validation.warnings.join("\n  - ")}`);
                }
            }
            return op;
        });
    }
    return rawParsed;
}
