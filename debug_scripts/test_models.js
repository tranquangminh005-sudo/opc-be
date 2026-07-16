const { GoogleGenerativeAI } = require('@google/generative-ai');
require('dotenv').config();
const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);

async function testModels() {
    console.log("Đang kiểm tra các phiên bản AI...");
    const models = ["gemini-1.5-flash", "gemini-1.5-pro", "gemini-1.0-pro", "gemini-pro"];
    for (const m of models) {
        try {
            const model = genAI.getGenerativeModel({ model: m });
            const result = await model.generateContent("hi");
            console.log(`[OK] ${m} -> SẴN SÀNG!`);
        } catch (e) {
            console.log(`[LỖI] ${m} -> ${e.message}`);
        }
    }
}
testModels();
