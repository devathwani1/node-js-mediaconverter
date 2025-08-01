import path from "path";
import fs from "fs";
import { promises as fsPromises } from "fs";
import AdmZip from "adm-zip";
import { spawn } from "child_process";
import { CONVERTED_DIR, PDF_PYTHON_SCRIPT } from "../constants/index.js";
import { PDFDocument } from "pdf-lib";
import { pdf } from "pdf-to-img";





// Converts all pages of PDF to images
export async function pdfToImg(inputFilePath: string): Promise<string[]> {
    console.log("hitting the pdf to image function");

    const outputDir = path.join(CONVERTED_DIR, "images");
    await fsPromises.mkdir(outputDir, { recursive: true });

    const imageFilenames: string[] = [];

    const document = await pdf(inputFilePath, { scale: 2.0 }); // You can tweak scale if needed

    let counter = 1;
    for await (const imageBuffer of document) {
        const imageFilename = `page-${counter}.jpeg`;
        const outputPath = path.join(outputDir, imageFilename);

        await fsPromises.writeFile(outputPath, imageBuffer);
        imageFilenames.push(imageFilename);
        counter++;
    }

    console.log(`Generated ${imageFilenames.length} images`);
    return imageFilenames;
}

// PDF to ZIP of images
export async function pdfToZip(inputFilePath: string): Promise<string> {
    console.log("hitting pdf to zip function");

    const outputDir = path.join(CONVERTED_DIR,"images")
    const imageFilenames = await pdfToImg(inputFilePath);

    if (imageFilenames.length === 0) {
        throw new Error("No images were generated from the PDF.");
    }

    const zip = new AdmZip();

    for (const filename of imageFilenames) {
        const filePath = path.join(outputDir, filename);
        zip.addLocalFile(filePath);
    }

    const baseName = path.parse(inputFilePath).name.replace(/[^a-z0-9]/gi, "_");
    const zipFileName = `${baseName}_${Date.now()}.zip`;
    const zipFilePath = path.join(CONVERTED_DIR, zipFileName);

    zip.writeZip(zipFilePath);
    return zipFileName;
}

// Wrapper to return either a single image or zip file
export async function convertPdfToImagesOrZip(inputFilePath: string): Promise<string> {
    const imageFiles = await pdfToImg(inputFilePath);

    if (imageFiles.length === 0) {
        throw new Error("No images generated from PDF");
    }

    if (imageFiles.length === 1) {
        return path.join("images", imageFiles[0]);
    } else {
        return await pdfToZip(inputFilePath);
    }
}

// Convert PDF to DOCX using external Python script
export async function pdfToDocx(inputFilePath: string): Promise<string> {
    console.log("hitting pdfToDocx function");
    const outputDir: string = path.join(CONVERTED_DIR, "docx");
    const outputFileName: string = `${path.parse(inputFilePath).name.split(" ")[0]}.docx`;
    const outputPath: string = path.join(outputDir, outputFileName);

    await fsPromises.mkdir(outputDir, { recursive: true });

    return new Promise((resolve, reject) => {
        const pythonCommand = process.env.PYTHON_COMMAND || "python";

        const pythonProcess = spawn(pythonCommand, [PDF_PYTHON_SCRIPT, inputFilePath, outputPath]);

        pythonProcess.stdout.on("data", (data: Buffer) => {
            console.log(`Python stdout: ${data}`);
        });

        pythonProcess.stderr.on("data", (data: Buffer) => {
            console.error(`Python stderr: ${data}`);
        });

        pythonProcess.on("close", (code: number) => {
            if (code === 0) {
                resolve(outputFileName);
            } else {
                reject(new Error("Error converting PDF to DOCX"));
            }
        });
    });
}

// Get total number of pages in a PDF
export async function getPdfPageCount(filePath: string): Promise<number> {
    const pdfBuffer = await fsPromises.readFile(filePath);
    const pdfDoc = await PDFDocument.load(pdfBuffer);
    return pdfDoc.getPageCount();
}
