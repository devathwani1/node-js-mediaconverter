import cors from "cors";
import express, { Express, json, Request, Response, urlencoded } from "express";
import { CONVERTED_DIR, createFolder, PORT } from "./constants/index.js";
import { doSomethingWithImg } from "./handlers/imgHandler.js";
import { doSomethingWithPdf } from "./handlers/pdfHandler.js";
import { imgUpload, pdfUpload } from "./utils/multer.js";

async function main() {
    const app: Express = express();
    await createFolder();

    app.use(urlencoded({ extended: true }));
    app.use(json());
    app.use(cors());
    app.use("/converted", express.static(CONVERTED_DIR));

    app.get("/", (_req: Request, res: Response) => {
        res.status(200).json({ message: "Server is up and running" });
    });

    // 🖼️ Image upload route
    app.post(
        "/img-convert",
        imgUpload.single("uploaded_img"),
        doSomethingWithImg
    );

    // 📄 PDF upload route
    app.post(
        "/pdf-convert",
        pdfUpload.single("uploaded_pdf"),
        doSomethingWithPdf
    );

    // 🔄 Unified route: dynamically chooses based on `converterType`
    app.post("/prod/converter", async (req: Request, res: Response, next) => {
        console.log('This is the api!')
        const type = req.query.converterType as string;

        console.log(`Upload type : ${type}`)

        if (!type) {
            return res.status(400).json({
                message: "converterType query param is required (image/pdf)",
            });
        }

        if (type === "images") {
            imgUpload.single("uploaded_img")(req, res, (err: any) => {
                if (err) return next(err);
                doSomethingWithImg(req, res);
            });
        } else if (type === "pdf") {
            console.log("it's a pdf")
            pdfUpload.single("uploaded_pdf")(req, res, (err: any) => {
                if (err) return next(err);
                doSomethingWithPdf(req, res);
            });
        } else {
            return res.status(400).json({
                message: "Unsupported converterType. Use 'image' or 'pdf'.",
            });
        }
    });

    app.listen(PORT, () => {
        console.log(`Server is running on PORT ${PORT}`);
    });
}

main();
