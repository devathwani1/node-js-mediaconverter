import sharp, { FormatEnum } from "sharp";
import path from "path";
import { promises as fsPromises } from "fs";
import * as fs from "fs";
import * as bmp from "bmp-js";
import { PNG } from "pngjs";
import { CONVERTED_DIR, SUPPORTED_FORMATS, TEMP_DIR } from "../constants/index.js";
import potrace from "potrace";
import pngToIco from 'png-to-ico';


interface BmpData {
    data: Buffer;
    width: number;
    height: number;
}

async function convertToICO(inputPath: string, outputPath: string): Promise<void> {
    const buffer = await pngToIco(inputPath);
    await fsPromises.writeFile(outputPath, buffer);
}

async function convertToSVG(inputPath: string, outputPath: string): Promise<void> {
    return new Promise((resolve, reject) => {
        potrace.trace(inputPath, { color: "black" }, (err, svg) => {
            if (err) return reject(err);
            fs.writeFile(outputPath, svg, (err) => {
                if (err) return reject(err);
                resolve();
            });
        });
    });
}

function encodeWBMP(buffer: Buffer, width: number, height: number): Buffer {
    const header = Buffer.alloc(2);
    header[0] = 0; 
    header[1] = 0; 

    const rowSize = Math.ceil(width / 8);
    const wbmpBody = Buffer.alloc(rowSize * height);

    for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
            const pixelIndex = (y * width + x) * 4;
            const r = buffer[pixelIndex];
            const g = buffer[pixelIndex + 1];
            const b = buffer[pixelIndex + 2];

            const brightness = 0.299 * r + 0.587 * g + 0.114 * b;
            const bit = brightness > 127 ? 0 : 1;

            if (bit) {
                const byteIndex = y * rowSize + (x >> 3);
                wbmpBody[byteIndex] |= 0x80 >> (x % 8);
            }
        }
    }

    return Buffer.concat([header, wbmpBody]);
}


async function convertBMPtoPNG(
    inputPath: string,
    outputDir: string
): Promise<string> {
    if (
        !fs.existsSync(inputPath) ||
        path.extname(inputPath).toLowerCase() !== ".bmp"
    ) {
        throw new Error("Input file must be a valid BMP file");
    }

    if (!fs.existsSync(outputDir)) {
        await fsPromises.mkdir(outputDir, { recursive: true });
    }

    const bmpBuffer = fs.readFileSync(inputPath);
    const bmpData = bmp.decode(bmpBuffer);
    const { width, height, data } = bmpData;
    const rgbaData = Buffer.alloc(data.length);
    for (let i = 0; i < data.length; i += 4) {
        rgbaData[i] = data[i + 2]; // R
        rgbaData[i + 1] = data[i + 1]; // G
        rgbaData[i + 2] = data[i]; // B
        rgbaData[i + 3] = data[i + 3]; // A
    }

    const fileName =
        path.basename(inputPath, path.extname(inputPath)) + "_temp.png";
    const outputPath = path.join(outputDir, fileName);

    await sharp(rgbaData, { raw: { width, height, channels: 4 } })
        .toFormat("png", { compressionLevel: 9 })
        .toFile(outputPath);

    return outputPath;
}

async function convertToBMP(
    inputPath: string,
    outputDir: string
): Promise<string> {
    if (!fs.existsSync(outputDir)) {
        await fsPromises.mkdir(outputDir, { recursive: true });
    }

    const pngBuffer = fs.readFileSync(inputPath);
    const png = PNG.sync.read(pngBuffer);
    const bmpData: BmpData = {
        width: png.width,
        height: png.height,
        data: Buffer.from(png.data),
    };

    const bmpBuffer = bmp.encode(bmpData);
    const fileName = path.basename(inputPath, path.extname(inputPath)) + ".bmp";
    const outputPath = path.join(outputDir, fileName);

    await fsPromises.writeFile(outputPath, bmpBuffer.data);
    return outputPath;
}

export const imageConverter = async (
    inputFilePath: string,
    convertTo: string
): Promise<string> => {
    try {
        if (!fs.existsSync(inputFilePath)) {
            throw new Error("Input file does not exist");
        }

        const targetFormat = convertTo.toLowerCase();
        if (!SUPPORTED_FORMATS.includes(targetFormat)) {
            throw new Error(
                `Unsupported output format. Supported formats: ${SUPPORTED_FORMATS.join(
                    ", "
                )}`
            );
        }

        const inputExt = path
            .extname(inputFilePath)
            .toLowerCase()
            .replace(".", "");
        if (!SUPPORTED_FORMATS.includes(inputExt) && inputExt !== "bmp") {
            throw new Error(`Unsupported input format: ${inputExt}`);
        }

        const originalFilename = path
            .basename(inputFilePath, path.extname(inputFilePath))
            .replace(/\s+/g, "-");
        const outputFilename = `${originalFilename}_${Date.now()}_converted.${targetFormat}`;
        const outputPath = path.join(CONVERTED_DIR, outputFilename);
        let tempPngPath: string | null = null;

        try {
            if (targetFormat === 'svg'){
                tempPngPath = path.join(TEMP_DIR, `${originalFilename}_temp.png`);

                // Convert to PNG first if not already PNG
                if (inputExt !== "png") {
                    await sharp(inputFilePath).png().toFile(tempPngPath);
                } else {
                    fs.copyFileSync(inputFilePath, tempPngPath);
                }

                await convertToSVG(tempPngPath, outputPath);
                return outputFilename;
            }
            // Case 1: Input is BMP, output is not BMP
            else if (inputExt === "bmp" && targetFormat !== "bmp") {
                tempPngPath = await convertBMPtoPNG(inputFilePath, TEMP_DIR);
                await sharp(tempPngPath)
                    .toFormat(targetFormat as keyof FormatEnum)
                    .toFile(outputPath);
            }
            // Case 2: Input is not BMP, output is BMP
            else if (targetFormat === "bmp" && inputExt !== "bmp") {
                tempPngPath = path.join(
                    TEMP_DIR,
                    `${originalFilename}_temp.png`
                );
                await sharp(inputFilePath).png().toFile(tempPngPath);
                await convertToBMP(tempPngPath, CONVERTED_DIR);
                const bmpOutputPath = path.join(
                    CONVERTED_DIR,
                    `${originalFilename}_temp.bmp`
                );
                await fsPromises.rename(bmpOutputPath, outputPath);
            }
            // Case 3: Input is BMP, output is BMP
            else if (inputExt === "bmp" && targetFormat === "bmp") {
                await fsPromises.copyFile(inputFilePath, outputPath);
            }
            // Case 4: Any other format conversion
            else if (targetFormat === 'wbmp') {
                const wbmpBuffer = await sharp(inputFilePath)
                    .resize(256) // optional: resize for performance
                    .ensureAlpha()
                    .raw()
                    .toBuffer({ resolveWithObject: true });

                const { data, info } = wbmpBuffer;
                const wbmpData = encodeWBMP(data, info.width, info.height);

                await fsPromises.writeFile(outputPath, wbmpData);
            }
            else if (targetFormat === 'ico') {
                tempPngPath = path.join(TEMP_DIR, `${originalFilename}_temp.png`);

                // Read original dimensions
                const metadata = await sharp(inputFilePath).metadata();
                const size = Math.min(metadata.width || 256, metadata.height || 256); // fallback to 256

                // Resize to a square (using smallest dimension)
                await sharp(inputFilePath)
                    .resize(size, size) // ensure it's square
                    .png()
                    .toFile(tempPngPath);

                await convertToICO(tempPngPath, outputPath);
            }

            else {
                await sharp(inputFilePath)
                    .toFormat(targetFormat as keyof FormatEnum)
                    .toFile(outputPath);
            }


            return outputFilename;
        } finally {
            if (tempPngPath && fs.existsSync(tempPngPath)) {
                try {
                    await fsPromises.unlink(tempPngPath);
                } catch (err) {
                    console.warn(
                        `Failed to delete temp file ${tempPngPath}:`,
                        err
                    );
                }
            }
        }
    } catch (error) {
        console.error(`Error in imageConverter: ${(error as Error).message}`);
        throw error;
    }
};
