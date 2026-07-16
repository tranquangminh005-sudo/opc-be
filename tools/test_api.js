const axios = require('axios');

// --- ĐIỀN API LOCAL CỦA BẠN MUỐN TEST VÀO ĐÂY ---
const LOCAL_API_URL = "http://localhost:3000/api/dashboard";

async function testAPI() {
    try {
        console.log(`-> Đang gọi API: ${LOCAL_API_URL}...`);
        const res = await axios.get(LOCAL_API_URL);
        
        console.log("✅ KẾT QUẢ API TRẢ VỀ:");
        console.log(res.data);
    } catch (e) {
        console.error("❌ LỖI GỌI API:", e.message);
    }
}
testAPI();
