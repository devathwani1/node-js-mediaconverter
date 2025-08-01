import { Request, Response } from "express";
import path from "path";
import { pdfToDocx, pdfToImg,convertPdfToImagesOrZip } from "../controllers/pdf-converter.js";

interface CustomRequest extends Request {
    file?: Express.Multer.File;
}

const PDF_MIME_TYPE = "application/pdf";
const SUPPORTED_PDF_FORMATS = ["docx", "images"];

export async function doSomethingWithPdf(
    req: CustomRequest,
    res: Response
): Promise<void> {
    console.log('hitting the pdf funciton')
    console.log(req.file)
    if (!req.file) {
        res.status(400).json({ message: "No PDF file uploaded" });
        return;
    }
    console.log(req.file.mimetype)
    if (req.file.mimetype !== PDF_MIME_TYPE) {
        res.status(400).json({
            message: `Invalid file type. Supported format: ${PDF_MIME_TYPE}`,
        });
        return;
    }

    const convertTo: string | undefined = req.query.destFileType as string;
    console.log(convertTo)
    if (!convertTo) {
        res.status(400).json({
            message: "convertTo parameter is required in the request body",
        });
        return;
    }
    if (!SUPPORTED_PDF_FORMATS.includes(convertTo)) {
        console.log('unsupported output')
        res.status(400).json({
            message: `Unsupported output format. Supported formats: ${SUPPORTED_PDF_FORMATS.join(
                ", "
            )}`,
        });
        return;
    }

    const reqFilePath = req.file.path;

    try {
         const baseUrl = `${req.protocol}://${req.get("host")}`;
        let downloadLink: string | string[];

        if (convertTo === "images") {
            const convertedFilePaths = await convertPdfToImagesOrZip(reqFilePath);
            downloadLink = `${baseUrl}/converted/${convertedFilePaths}`
            console.log(downloadLink)
        } else {
            const convertedFileName = await pdfToDocx(reqFilePath);
            downloadLink =  `${baseUrl}/converted/docx/${convertedFileName}`
        }

        const responseMessage = {
            success: true,
            error: null,
            input_filename: req.file.filename,
            download_link:  downloadLink,
        };
        res.status(201).json(responseMessage);
    } catch (error) {
        const responseMessage = {
            success: false,
            error: String(error),
        };
        res.status(500).json(responseMessage);
    }
}
