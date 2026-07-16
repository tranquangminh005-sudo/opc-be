const sql = require('mssql');
const dbConfig = {
    user: 'sa', password: '123456', server: 'localhost', port: 1433, database: 'opc',
    options: { encrypt: false, trustServerCertificate: true }
};

async function testDB() {
    try {
        console.log("-> Đang kết nối CSDL...");
        const pool = await sql.connect(dbConfig);
        
        // --- VIẾT CÂU LỆNH SQL CỦA BẠN VÀO ĐÂY ---
        const queryStr = "SELECT TOP 5 * FROM Orders ORDER BY PostingDate DESC";
        
        console.log(`-> Đang chạy truy vấn: ${queryStr}`);
        const res = await pool.request().query(queryStr);
        
        console.log("✅ KẾT QUẢ:", res.recordset);
    } catch(e) {
        console.error("❌ LỖI:", e.message);
    }
    process.exit();
}
testDB();
