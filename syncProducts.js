const axios = require('axios');
const sql = require('mssql');
const xml2js = require('xml2js');

// 1. CẤU HÌNH DATABASE
require('dotenv').config();
const dbConfig = {
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD, 
    server: process.env.DB_SERVER,
    port: parseInt(process.env.DB_PORT) || 1433,
    database: process.env.DB_NAME,
    options: {
        encrypt: false,
        trustServerCertificate: true
    }
};

// 2. Cấu hình SOAP API Sản phẩm (Dùng tài khoản API OPC)
const SOAP_URL = "https://my427593.businessbydesign.cloud.sap/sap/bc/srt/scs/sap/querymaterialin";
const API_OPC_USERNAME = '_OPC1'; // Thay bằng tài khoản api opc của bạn
const API_OPC_PASSWORD = 'itOpc@560110'; // Thay bằng mật khẩu api opc của bạn

// Đoạn XML cấu trúc lệnh lấy sản phẩm gửi lên SAP
const soapRequestXml = `
<soapenv:Envelope xmlns:soapenv="http://schemas.xmlsoap.org/soap/envelope/" xmlns:glob="http://sap.com/xi/SAPGlobal20/Global">
   <soapenv:Header/>
   <soapenv:Body>
      <glob:MaterialByElementsQuery_sync>
         <MaterialSelectionByElements></MaterialSelectionByElements>
         <ProcessingConditions>
            <QueryHitsMaximumNumberValue>50</QueryHitsMaximumNumberValue>
            <QueryHitsUnlimitedIndicator>false</QueryHitsUnlimitedIndicator>
         </ProcessingConditions>
      </glob:MaterialByElementsQuery_sync>
   </soapenv:Body>
</soapenv:Envelope>`;

async function syncProducts() {
    try {
        console.log("⏳ Đang kết nối lấy danh sách Vật tư/Sản phẩm từ SAP SOAP API...");

        // Gửi request POST chứa payload XML lên SOAP Endpoint
        const response = await axios.post(SOAP_URL, soapRequestXml, {
            auth: {
                username: API_OPC_USERNAME,
                password: API_OPC_PASSWORD
            },
            headers: {
                'Content-Type': 'text/xml; charset=utf-8'
            }
        });

        console.log("✅ Đã nhận dữ liệu XML. Đang xử lý bóc tách...");

        // Khởi tạo bộ chuyển đổi XML -> JSON (Xóa bỏ các tiền tố namespace để đọc code cho mượt)
        const parser = new xml2js.Parser({ 
            explicitArray: false, 
            ignoreAttrs: true,
            tagNameProcessors: [xml2js.processors.stripPrefix] 
        });

        const result = await parser.parseStringPromise(response.data);
        
        // Trỏ đường dẫn đến mảng danh sách sản phẩm theo cấu trúc XML
        let materials = result.Envelope.Body.MaterialByElementsResponse_sync.Material;

        // Trường hợp SAP chỉ trả về đúng 1 sản phẩm, ép nó thành mảng để vòng lặp ko bị lỗi
        if (!Array.isArray(materials)) {
            materials = [materials];
        }

        console.log(`📦 Tìm thấy ${materials.length} sản phẩm từ SAP. Tiến hành nạp vào SQL Server...`);

        // Kết nối Database SQL Server
        let pool = await sql.connect(dbConfig);

        for (let mat of materials) {
            // Trích xuất các thuộc tính dựa trên đoạn mẫu dữ liệu bạn gửi
            const id = mat.InternalID;
            const name = mat.Description && mat.Description.Description ? mat.Description.Description : '';
            const unit = mat.BaseMeasureUnitCode;
            const category = mat.ProductCategoryID;

            // Đồng bộ vào bảng Products
            await pool.request()
                .input('id', sql.VarChar, id)
                .input('name', sql.NVarChar, name)
                .input('unit', sql.VarChar, unit)
                .input('category', sql.VarChar, category)
                .query(`
                    IF EXISTS (SELECT 1 FROM Products WHERE ProductID = @id)
                        UPDATE Products SET ProductName = @name, UnitCode = @unit, CategoryID = @category WHERE ProductID = @id
                    ELSE
                        INSERT INTO Products (ProductID, ProductName, UnitCode, CategoryID) VALUES (@id, @name, @unit, @category)
                `);
        }

        console.log("🎉 ĐỒNG BỘ SẢN PHẨM THÀNH CÔNG!");
        process.exit(0);

    } catch (error) {
        console.error("❌ Lỗi đồng bộ sản phẩm:", error.message);
        process.exit(1);
    }
}

syncProducts();