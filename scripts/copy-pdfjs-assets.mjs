import { access, cp, mkdir } from "node:fs/promises";
import path from "node:path";

const packageRoot = path.resolve("node_modules/pdfjs-dist");
const outputRoot = path.resolve("public/pdfjs");

const resources = ["cmaps", "standard_fonts", "wasm"];
for (const resource of resources) {
  const source = path.join(packageRoot, resource);
  const target = path.join(outputRoot, resource);
  try {
    await access(source);
  } catch {
    if (resource === "wasm") continue;
    throw new Error(
      "PDF.js asset folder is missing: " + source +
      ". Reinstall dependencies before building Study Lab."
    );
  }
  await mkdir(path.dirname(target), { recursive: true });
  await cp(source, target, { recursive: true, force: true });
}

console.log("Copied PDF.js CMaps, standard fonts and decoder assets into public/pdfjs.");
