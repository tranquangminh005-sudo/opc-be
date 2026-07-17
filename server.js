const express = require('express');
const sql = require('mssql');
const { Pool: PgPool } = require('pg');
const cors = require('cors');
const axios = require('axios');
const path = require('path');
const { exec } = require('child_process'); 
const logger = require('./logger');
const { kiemTraVaGhiSo, batBuocLaAdmin } = require('./middleware');
require('dotenv').config({ path: '.env' });
const { GoogleGenerativeAI, SchemaType } = require('@google/generative-ai');
const app = express();
const corsOptions = {
    origin: '*',
    allowedHeaders: ['Content-Type', 'role', 'employeeid'],
    optionsSuccessStatus: 200
};
app.use(cors(corsOptions));
app.use(express.json());
app.use(kiemTraVaGhiSo);

// ==========================================
// TỰ ĐỘNG PHÁT HIỆN: Xài PostgreSQL (Render) hay SQL Server (Local)?
// ==========================================
const usePostgres = !!process.env.DATABASE_URL;

// Cấu hình SQL Server (Local)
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

// Cấu hình PostgreSQL (Render)
let pgPool = null;
if (usePostgres) {
    pgPool = new PgPool({
        connectionString: process.env.DATABASE_URL,
        ssl: { rejectUnauthorized: false }
    });
}

// HÀM TRUNG GIAN: Gọi Database mà không cần biết đang xài loại nào
async function dbQuery(queryText, params) {
    if (usePostgres) {
        const result = await pgPool.query(queryText, params);
        return result.rows;
    } else {
        const pool = await sql.connect(dbConfig);
        const request = pool.request();
        if (params) {
            params.forEach((val, i) => {
                request.input(`p${i}`, val);
            });
            // Chuyển $1, $2... thành @p0, @p1... cho SQL Server
            queryText = queryText.replace(/\$(\d+)/g, (_, n) => `@p${parseInt(n) - 1}`);
        }
        const result = await request.query(queryText);
        return result.recordset;
    }
}

// Cấu hình SAP
const sapAuth = {
    username: process.env.SAP_USERNAME,
    password: process.env.SAP_PASSWORD
};
// URL chốt hạ có số 5
const sapSoapUrl = process.env.SAP_URL;

// 1.5. API ĐĂNG NHẬP
// ==========================================
app.post('/api/login', async (req, res) => {
    try {
        const { username, password } = req.body; 
        const rows = await dbQuery(
            `SELECT "EmployeeID", "EmployeeName", "Role" FROM "Employees" WHERE "Username" = $1 AND "Password" = $2`,
            [username, password]
        );
        if (rows.length > 0) {
            const user = rows[0];
            res.json({
                success: true,
                message: "Đăng nhập thành công!",
                data: {
                    id: user.EmployeeID,
                    name: user.EmployeeName,
                    role: user.Role
                }
            });
        } else {
            res.status(401).json({ success: false, message: "Sai tài khoản/mật khẩu!" });
        }
    } catch (err) {
        res.status(500).json({ success: false, message: "Lỗi Server!" });
    }
});
// ===================================
// 2. API ĐỌC TỪ LOCAL SQL 
// ==========================================

app.get('/api/customers', async (req, res) => {
    try {
        const rows = await dbQuery('SELECT "CustomerID", "CustomerName" FROM "Customers"');
        res.json(rows);
    } catch (err) {
        console.error("Lỗi Database Khách hàng:", err.message);
        res.status(500).json({ message: "Lỗi kết nối Database" });
    }
});

app.get('/api/products', async (req, res) => {
    try {
        const rows = await dbQuery('SELECT "ProductID", "ProductName", "UnitCode" FROM "Products"');
        res.json(rows);
    } catch (err) {
        console.error("Lỗi Database Sản phẩm:", err.message);
        res.status(500).json({ message: "Lỗi kết nối Database" });
    }
});

app.get('/api/employees', async (req, res) => {
    try {
        const rows = await dbQuery('SELECT "EmployeeID", "EmployeeName" FROM "Employees" ORDER BY "EmployeeName"');
        res.json(rows);
    } catch (err) {
        console.error("Lỗi Database Nhân viên:", err.message);
        res.status(500).json({ message: "Lỗi kết nối Database" });
    }
});

// ==========================================
// 3. API TẠO ĐƠN HÀNG LÊN SAP (BẢN CHUẨN - KHÔNG ACTION CODE)
// ==========================================
// ==========================================
// 3. API TẠO ĐƠN HÀNG LÊN SAP (CẤU TRÚC CHUẨN SAP BYDESIGN)
// ==========================================
app.post('/api/create-order', async (req, res) => {
    const { CustomerID, EmployeeID, Items } = req.body;

    try {
        console.log(`\n--- YÊU CẦU ĐẶT HÀNG MỚI ---`);
        console.log(`Khách: ${CustomerID}`);
        console.log("Danh sách sản phẩm nhận được:", Items);

        if (!Items || Items.length === 0) {
            return res.status(400).json({ message: "Chưa có sản phẩm nào được chọn!" });
        }

        // BƯỚC 1: RÁP SẢN PHẨM (Sửa thành ItemScheduleLine và thêm actionCode)
        let itemsXml = '';
        Items.forEach((item, index) => {
            itemsXml += `
            <Item actionCode="01">
                <ID>${(index + 1) * 10}</ID>
                <ItemProduct>
                    <ProductInternalID>${item.ProductID}</ProductInternalID>
                </ItemProduct>
                <ItemScheduleLine>
                    <Quantity unitCode="EA">${item.Quantity}</Quantity>
                </ItemScheduleLine>
            </Item>`;
        });

        // BƯỚC 2: RÁP PAYLOAD XML (Thêm actionCode vào SalesOrder)
        const soapRequestXml = `
        <soapenv:Envelope xmlns:soapenv="http://schemas.xmlsoap.org/soap/envelope/" xmlns:glob="http://sap.com/xi/SAPGlobal20/Global">
           <soapenv:Header/>
           <soapenv:Body>
              <glob:SalesOrderBundleMaintainRequest_sync>
                 <BasicMessageHeader/>
                 <SalesOrder actionCode="01">
                    <Name languageCode="EN">Thực tập</Name>
                    <AccountParty>
                       <PartyID>${CustomerID}</PartyID>
                    </AccountParty>
                    <EmployeeResponsibleParty>
                       <PartyID>${EmployeeID}</PartyID>
                    </EmployeeResponsibleParty>
                    ${itemsXml}
                 </SalesOrder>
              </glob:SalesOrderBundleMaintainRequest_sync>
           </soapenv:Body>
        </soapenv:Envelope>`;

        console.log("--- TOÀN BỘ ĐOẠN XML SẼ GỬI LÊN SAP ---");
        console.log(soapRequestXml);
        console.log("---------------------------------------");

        console.log("-> Đang đẩy thẳng XML lên hệ thống SAP...");
        const response = await axios.post(sapSoapUrl, soapRequestXml, {
            auth: sapAuth,
            headers: {
                'Content-Type': 'text/xml; charset=utf-8'
            }
        });

        // BƯỚC 3: KIỂM TRA PHẢN HỒI TỪ SAP
        const parser = new xml2js.Parser({ explicitArray: false, ignoreAttrs: true, tagNameProcessors: [xml2js.processors.stripPrefix] });
        const result = await parser.parseStringPromise(response.data);
        
        let isError = false;
        let errorMsg = '';
        
        try {
            const log = result.Envelope.Body.SalesOrderBundleMaintainConfirmation_sync.Log;
            if (log && log.MaximumLogItemSeverityCode === '3') {
                isError = true;
                let items = Array.isArray(log.Item) ? log.Item : [log.Item];
                errorMsg = items.map(i => i.Note).join('; ');
            }
        } catch(e) {}

        if (isError) {
            console.error("SAP trả về lỗi:", errorMsg);
            return res.status(400).json({ success: false, message: errorMsg });
        }

        // BƯỚC 4: Lấy mã đơn hàng mới từ SAP về lưu vào SQL Server
        const newOrderID = result.Envelope.Body.SalesOrderBundleMaintainConfirmation_sync.SalesOrder.ID;
        console.log(`Tạo đơn hàng trên SAP thành công! Mã đơn hàng mới: ${newOrderID}`);
        
        const pool = await sql.connect(dbConfig);
        
        // Lưu Order
        let totalRev = 0;
        Items.forEach(i => totalRev += i.Quantity * 1000); // Tạm tính doanh thu nếu chưa có
        
        await pool.request()
            .input('oid', sql.VarChar, newOrderID)
            .input('cid', sql.VarChar, CustomerID)
            .input('eid', sql.VarChar, EmployeeID)
            .input('pdate', sql.DateTime, new Date())
            .input('status', sql.NVarChar, 'Unknown')
            .input('dist', sql.NVarChar, 'Unknown')
            .input('rev', sql.Float, totalRev)
            .query(`INSERT INTO Orders (OrderID, CustomerID, EmployeeID, PostingDate, OrderStatus, DistributionChannel, TotalRevenue, SyncDate) 
                    VALUES (@oid, @cid, @eid, @pdate, @status, @dist, @rev, GETDATE())`);
                    
        // Lưu OrderDetails
        for (let item of Items) {
            await pool.request()
                .input('oid', sql.VarChar, newOrderID)
                .input('pid', sql.VarChar, item.ProductID)
                .input('qty', sql.Int, parseInt(item.Quantity))
                .input('amt', sql.Decimal(18,2), parseInt(item.Quantity) * 1000)
                .query(`INSERT INTO OrderDetails (OrderID, ProductID, Quantity, Amount) VALUES (@oid, @pid, @qty, @amt)`);
        }

        res.json({ message: `Đã tạo đơn hàng [${newOrderID}] thành công!` });

    } catch (error) {
        console.error("❌ Lỗi hệ thống:", error.message);
        if (error.response && error.response.data) {
            console.error("Chi tiết phản hồi lỗi từ SAP:\n", error.response.data);
        }
        res.status(500).json({ message: "Lỗi kết nối hoặc xử lý đơn hàng trên SAP." });
    }
});

// ==========================================
// 4. API DÀNH CHO TRANG DASHBOARD BÁO CÁO
// ==========================================
// ==========================================
// 4. API BÁO CÁO DASHBOARD (CÓ PHÂN QUYỀN)
// ==========================================
app.get('/api/dashboard', async (req, res) => {
    try {
        const role = req.headers['role'];
        const empId = req.headers['employeeid'];

        let dieuKienLoc = "";
        if (role === 'ADMIN') {
            dieuKienLoc = "";
        } else if (role === 'SALES') {
            dieuKienLoc = `WHERE O.EmployeeID = '${empId}'`;
        } else {
            return res.status(403).json({ success: false, message: "Thẻ giả mạo!" });
        }

        const pool = await sql.connect(dbConfig);

        // Truy vấn 1: Tổng quan KPI
        const kpiResult = await pool.query(`
            SELECT 
                COUNT(O.OrderID) as TotalOrders,
                ISNULL(SUM(O.TotalRevenue), 0) as TotalRevenue,
                COUNT(DISTINCT O.CustomerID) as TotalCustomers
            FROM Orders O
            ${dieuKienLoc}
        `);

        // Truy vấn 2: Danh sách đơn gần đây
        const recentOrders = await pool.query(`
            SELECT TOP 500 O.OrderID, O.PostingDate, C.CustomerName, O.TotalRevenue, O.OrderStatus, O.DistributionChannel, E.EmployeeName
            FROM Orders O
            LEFT JOIN Customers C ON O.CustomerID = C.CustomerID
            LEFT JOIN Employees E ON O.EmployeeID = E.EmployeeID
            ${dieuKienLoc}
            ORDER BY O.PostingDate DESC
        `);

        // Truy vấn 3: Biểu đồ doanh thu
        const chartData = await pool.query(`
            SELECT 
                CONCAT(N'Tháng ', MONTH(O.PostingDate), ' - ', YEAR(O.PostingDate)) as MonthLabel,
                SUM(O.TotalRevenue) as MonthlyRevenue
            FROM Orders O
            ${dieuKienLoc}
            GROUP BY CONCAT(N'Tháng ', MONTH(O.PostingDate), ' - ', YEAR(O.PostingDate)), YEAR(O.PostingDate), MONTH(O.PostingDate)
            ORDER BY YEAR(O.PostingDate), MONTH(O.PostingDate)
        `);

        // Truy vấn 4: Dữ liệu theo Kênh phân phối (OTC/ETC)
        const businessModelData = await pool.query(`
            SELECT O.DistributionChannel, 
                   ISNULL(SUM(O.TotalRevenue), 0) as TotalRevenue, 
                   COUNT(O.OrderID) as TotalOrders
            FROM Orders O
            ${dieuKienLoc}
            GROUP BY O.DistributionChannel
        `);

        // Truy vấn 5: Sản phẩm bán chạy
        const productData = await pool.query(`
            SELECT TOP 10 P.ProductName, SUM(OD.Quantity) as TotalQuantity
            FROM OrderDetails OD
            JOIN Orders O ON OD.OrderID = O.OrderID
            JOIN Products P ON OD.ProductID = P.ProductID
            ${dieuKienLoc}
            GROUP BY P.ProductName
            ORDER BY TotalQuantity DESC
        `);

        // Truy vấn 6: Khách hàng mua nhiều
        const customerData = await pool.query(`
            SELECT TOP 10 C.CustomerName, COUNT(O.OrderID) as TotalOrders
            FROM Orders O
            JOIN Customers C ON O.CustomerID = C.CustomerID
            ${dieuKienLoc}
            GROUP BY C.CustomerName
            ORDER BY TotalOrders DESC
        `);

        res.json({
            success: true,
            kpis: kpiResult.recordset[0],
            recentOrders: recentOrders.recordset,
            chartData: chartData.recordset,
            businessModelData: businessModelData.recordset,
            productData: productData.recordset,
            customerData: customerData.recordset
        });

    } catch (error) {
        console.error("Lỗi API Dashboard:", error);
        res.status(500).json({ success: false, message: "Lỗi kết nối CSDL" });
    }
});
        
// ==========================================
// 5. API TÌM KIẾM VÀ CHI TIẾT HÓA ĐƠN
// ==========================================
    app.get('/api/search', async (req, res) => {
        try {
            const role = req.headers['role'];
            const empId = req.headers['employeeid'];
            
            let dieuKienLoc = "";
            let params = [];
            let paramIndex = 1;
            
            let keywordParam = `%${req.query.q || ''}%`;
            params.push(keywordParam);
            
            let queryStr = `
                SELECT ${usePostgres ? '' : 'TOP 500 '} O."OrderID", O."PostingDate", C."CustomerName", O."TotalRevenue", O."OrderStatus", O."DistributionChannel", E."EmployeeName"
                FROM "Orders" O
                LEFT JOIN "Customers" C ON O."CustomerID" = C."CustomerID"
                LEFT JOIN "Employees" E ON O."EmployeeID" = E."EmployeeID"
                WHERE (O."OrderID" LIKE $1 OR C."CustomerName" LIKE $1 OR E."EmployeeName" LIKE $1)
            `;

            if (role === 'SALES') {
                paramIndex++;
                dieuKienLoc = ` AND O."EmployeeID" = $${paramIndex}`;
                params.push(empId);
            } else if (role !== 'ADMIN') {
                return res.status(403).json({ success: false, message: "Thẻ giả mạo!" });
            }
            queryStr += dieuKienLoc;

            if (req.query.from) {
                paramIndex++;
                queryStr += ` AND O."PostingDate" >= $${paramIndex}`;
                params.push(new Date(req.query.from + 'T00:00:00.000Z'));
            }
            if (req.query.to) {
                paramIndex++;
                queryStr += ` AND O."PostingDate" <= $${paramIndex}`;
                params.push(new Date(req.query.to + 'T23:59:59.999Z'));
            }

            queryStr += ` ORDER BY O."PostingDate" DESC ${usePostgres ? 'LIMIT 500' : ''}`;
            
            const searchResult = await dbQuery(queryStr, params);
            res.json({ success: true, results: searchResult });
        } catch (err) {
            console.error("Lỗi API Search:", err);
            res.status(500).json({ success: false });
        }
    });

app.get('/api/order-detail/:id', async (req, res) => {
    try {
        const orderInfo = await dbQuery(`
            SELECT O.*, C."CustomerName" 
            FROM "Orders" O 
            LEFT JOIN "Customers" C ON O."CustomerID" = C."CustomerID" 
            WHERE O."OrderID" = $1
        `, [req.params.id]);
        
        const items = await dbQuery(`
            SELECT * 
            FROM "OrderItems" 
            WHERE "OrderID" = $1
            ORDER BY "LineNumber" ASC
        `, [req.params.id]);
        
        res.json({ success: true, order: orderInfo[0], items: items });
    } catch (err) {
        console.error("Lỗi API Order Detail:", err);
        res.status(500).json({ success: false });
    }
});

// ==========================================
// 5.5. API ĐỒNG BỘ DỮ LIỆU TỪ SAP (SYNC)
// ==========================================
app.get('/api/sync-sap', (req, res) => {
    console.log("-> Yêu cầu đồng bộ SAP từ Dashboard...");
    const { exec } = require('child_process');
    exec('node syncOrders.js', { cwd: __dirname }, (error, stdout, stderr) => {
        if (error) {
            console.error("Lỗi khi chạy file đồng bộ:", error);
            return res.status(500).json({ success: false, message: "Đồng bộ thất bại, xem log server." });
        }
        console.log("Kết quả đồng bộ:\n", stdout);
        res.json({ success: true, message: "Đồng bộ thành công dữ liệu mới nhất từ SAP!" });
    });
});
// ==========================================
// 5. AI CHATBOT (GEMINI FUNCTION CALLING)
// ==========================================
const fs = require('fs');

const chatTools = [{
  functionDeclarations: [
    {
      name: "execute_sql",
      description: `Truy vấn dữ liệu từ cơ sở dữ liệu. Sử dụng ${usePostgres ? 'PostgreSQL' : 'T-SQL (SQL Server)'}. Bảng "Orders", "OrderDetails", "Employees", "Customers", "Products". Nhớ dùng dấu nháy kép cho tên bảng và cột khi dùng PostgreSQL.`,
      parameters: {
        type: SchemaType.OBJECT,
        properties: { query: { type: SchemaType.STRING, description: `Câu lệnh SQL SELECT cần thực thi (cú pháp ${usePostgres ? 'PostgreSQL' : 'SQL Server'}).` } },
        required: ["query"]
      }
    },
    {
      name: "delete_order",
      description: "Xóa một đơn hàng bằng OrderID. Chỉ được phép gọi nếu người dùng là ADMIN.",
      parameters: {
        type: SchemaType.OBJECT,
        properties: { orderId: { type: SchemaType.STRING, description: "Mã đơn hàng cần xóa." } },
        required: ["orderId"]
      }
    },
    {
      name: "create_order",
      description: "Tạo một đơn hàng mới. Bắt buộc phải thu thập đủ 3 thông tin từ khách: Mã khách hàng, Mã sản phẩm và Số lượng. Nếu thiếu, hãy hỏi lại.",
      parameters: {
        type: SchemaType.OBJECT,
        properties: {
          customerId: { type: SchemaType.STRING, description: "Mã khách hàng" },
          productId: { type: SchemaType.STRING, description: "Mã sản phẩm" },
          quantity: { type: SchemaType.INTEGER, description: "Số lượng khách muốn mua" }
        },
        required: ["customerId", "productId", "quantity"]
      }
    }
  ]
}];

app.post('/api/chat', async (req, res) => {
    try {
        const { message, history, role, employeeId } = req.body;
        const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
        const model = genAI.getGenerativeModel({ model: process.env.GEMINI_MODEL, tools: chatTools });

        // Đọc luật từ file Text
        let noiQuyTXT = "Luôn xưng Em và gọi người dùng là Sếp.";
        if (fs.existsSync('luat_AI.txt')) {
            noiQuyTXT = fs.readFileSync('luat_AI.txt', 'utf8');
        }

        const systemPrompt = `[NỘI QUY CÔNG TY]:\n${noiQuyTXT}\n[NGƯỜI DÙNG HIỆN TẠI]: Role là ${role}, Mã là ${employeeId}. Đang dùng Database: ${usePostgres ? 'PostgreSQL' : 'SQL Server'}.
        - Nếu SALES: Khi truy vấn bảng Orders, BẮT BUỘC thêm điều kiện WHERE "EmployeeID" = '${employeeId}'. CẤM xóa đơn.
        - Nếu ADMIN: Toàn quyền.
        
        [CẤU TRÚC CƠ SỞ DỮ LIỆU]:
        - Bảng "Customers" ("CustomerID", "CustomerName", "Email", "Phone", "ContactName", "DunsID", "DiscountCode", "LastSyncDate"). Lưu ý: "DiscountCode" chứa mã chiết khấu thanh toán (Vd: Z028, Z014).
        - Bảng "Discounts" ("DiscountCode", "DiscountName", "DiscountPercent"). 
        - Bảng "Orders" ("OrderID", "CustomerID", "EmployeeID", "PostingDate", "OrderStatus", "DistributionChannel", "TotalRevenue", "SyncDate").
        - Bảng "OrderDetails" ("OrderID", "ProductID", "Quantity", "Amount").
        - Bảng "Products" ("ProductID", "ProductName", "UnitCode").
        
        [LƯU Ý QUAN TRỌNG]: ${usePostgres ? 'Luôn luôn sử dụng Dấu Nháy Kép (") bọc tên Bảng và tên Cột trong PostgreSQL. Dùng LIMIT thay cho TOP.' : 'Sử dụng T-SQL tiêu chuẩn cho SQL Server. Dùng TOP thay cho LIMIT.'}`;

        let fullHistory = [{ role: "user", parts: [{ text: systemPrompt }] }, { role: "model", parts: [{ text: "Đã rõ." }] }];
        if (history && Array.isArray(history)) {
            fullHistory = fullHistory.concat(history);
        }

        const chat = model.startChat({
            history: fullHistory
        });

        let result = await chat.sendMessage(message);
        let MAX_TURNS = 5;
        let turn = 0;
        let finalReply = "";

        while (turn < MAX_TURNS) {
            let responseParts = result.response.functionCalls();
            if (responseParts && responseParts.length > 0) {
                const call = responseParts[0];
                let apiResponse = "";
                
                if (call.name === "execute_sql") {
                    let sqlQuery = call.args.query;
                    console.log(`[AI ĐANG TRUY VẤN SQL]: ${sqlQuery}`);

                    if (role !== 'ADMIN' && !sqlQuery.includes(employeeId)) {
                       apiResponse = JSON.stringify({ error: "Lỗi: Không được xem dữ liệu người khác." });
                    } else if (!sqlQuery.toLowerCase().trim().startsWith("select")) {
                       apiResponse = JSON.stringify({ error: "Lỗi: Chỉ cho phép lệnh SELECT." });
                    } else {
                       try { 
                           let dbRes;
                           if (usePostgres) {
                               const pgRes = await pgPool.query(sqlQuery);
                               dbRes = pgRes.rows;
                           } else {
                               const sqlPool = await sql.connect(dbConfig);
                               const sqlRes = await sqlPool.query(sqlQuery);
                               dbRes = sqlRes.recordset;
                           }
                           const dataGioiHan = dbRes.slice(0, 5); 
                           apiResponse = JSON.stringify(dataGioiHan); 
                           console.log(`[SQL TRẢ VỀ THÀNH CÔNG]: Lấy được ${dbRes.length} dòng.`);
                       } catch(e) { 
                           apiResponse = JSON.stringify({ error: e.message }); 
                           console.log(`[LỖI SQL]: ${e.message}`);
                       }
                    }
                }
                else if (call.name === "delete_order") {
                    if (role === 'ADMIN') {
                        try {
                            await dbQuery(`DELETE FROM "OrderDetails" WHERE "OrderID" = $1`, [call.args.orderId]);
                            await dbQuery(`DELETE FROM "Orders" WHERE "OrderID" = $1`, [call.args.orderId]);
                            apiResponse = JSON.stringify({ success: `Đã xóa đơn ${call.args.orderId}` });
                        } catch(e) { apiResponse = JSON.stringify({ error: e.message }); }
                    } else { apiResponse = JSON.stringify({ error: "Access Denied." }); }
                }
                else if (call.name === "create_order") {
                    try {
                        let newOrderId;
                        if (usePostgres) {
                            const orderResult = await pgPool.query(`INSERT INTO "Orders" ("OrderID", "CustomerID", "EmployeeID", "PostingDate", "OrderStatus") VALUES (gen_random_uuid()::varchar(50), $1, $2, CURRENT_TIMESTAMP, 'Pending') RETURNING "OrderID"`, [call.args.customerId, employeeId]);
                            newOrderId = orderResult.rows[0].OrderID;
                            await pgPool.query(`INSERT INTO "OrderDetails" ("OrderID", "ProductID", "Quantity") VALUES ($1, $2, $3)`, [newOrderId, call.args.productId, call.args.quantity]);
                        } else {
                            const sqlPool = await sql.connect(dbConfig);
                            const orderResult = await sqlPool.request()
                                .input('custId', sql.VarChar, call.args.customerId)
                                .input('empId', sql.VarChar, employeeId)
                                .query(`INSERT INTO "Orders" ("CustomerID", "EmployeeID", "PostingDate", "OrderStatus") VALUES (@custId, @empId, GETDATE(), 'Pending'); SELECT SCOPE_IDENTITY() AS NewOrderID;`);
                            newOrderId = orderResult.recordset[0].NewOrderID;
                            await sqlPool.request()
                                .input('oId', sql.Int, newOrderId).input('pId', sql.VarChar, call.args.productId).input('qty', sql.Int, call.args.quantity)
                                .query(`INSERT INTO "OrderDetails" ("OrderID", "ProductID", "Quantity") VALUES (@oId, @pId, @qty);`);
                        }
                        apiResponse = JSON.stringify({ success: `Tạo đơn thành công! Mã đơn: ${newOrderId}` });
                    } catch(e) { apiResponse = JSON.stringify({ error: e.message }); }
                }

                result = await chat.sendMessage([{ functionResponse: { name: call.name, response: { result: apiResponse } } }]);
                turn++;
            } else {
                finalReply = result.response.text();
                break;
            }
        }
        
        if (!finalReply || finalReply.trim() === '') {
            finalReply = "Em đã xử lý xong nhưng không diễn đạt được. Sếp thông cảm kiểm tra log nhé!";
        }
        res.json({ success: true, reply: finalReply });
    } catch (err) {
        console.error("Chat Error:", err);
        res.json({ success: false, message: err.message });
    }
});






// ==========================================
// 6. KIỂM TRA DATABASE VÀ KHỞI ĐỘNG SERVER
// ==========================================
const PORT = process.env.PORT || 3000;

async function startServer() {
    if (usePostgres) {
        // Chế độ Render: Dùng PostgreSQL
        try {
            await pgPool.query('SELECT 1');
            console.log("\n🟢 [THÀNH CÔNG] Đã kết nối tới PostgreSQL trên Render!");
            
            // Tự động tạo bảng nếu chưa có
            console.log("🔧 Đang kiểm tra và khởi tạo cấu trúc Database...");
            const fs = require('fs');
            const setupSql = `
                CREATE TABLE IF NOT EXISTS "Employees" ("EmployeeID" VARCHAR(50) PRIMARY KEY, "EmployeeName" VARCHAR(200), "Username" VARCHAR(100), "Password" VARCHAR(100), "Role" VARCHAR(50));
                CREATE TABLE IF NOT EXISTS "Customers" ("CustomerID" VARCHAR(50) PRIMARY KEY, "CustomerName" VARCHAR(200), "Email" VARCHAR(200), "Phone" VARCHAR(50), "ContactName" VARCHAR(200), "DunsID" VARCHAR(50), "DiscountCode" VARCHAR(50), "LastSyncDate" TIMESTAMP);
                CREATE TABLE IF NOT EXISTS "Discounts" ("DiscountCode" VARCHAR(50) PRIMARY KEY, "DiscountName" VARCHAR(200), "DiscountPercent" DECIMAL(5,2));
                CREATE TABLE IF NOT EXISTS "Products" ("ProductID" VARCHAR(50) PRIMARY KEY, "ProductName" VARCHAR(200), "UnitCode" VARCHAR(50));
                CREATE TABLE IF NOT EXISTS "Orders" ("OrderID" VARCHAR(50) PRIMARY KEY, "CustomerID" VARCHAR(50), "EmployeeID" VARCHAR(50), "PostingDate" TIMESTAMP, "OrderDate" TIMESTAMP, "OrderStatus" VARCHAR(50), "DistributionChannel" VARCHAR(100), "TotalRevenue" DECIMAL(18,2), "SyncDate" TIMESTAMP, "Status" VARCHAR(50));
                CREATE TABLE IF NOT EXISTS "OrderDetails" ("OrderID" VARCHAR(50), "ProductID" VARCHAR(50), "Quantity" INTEGER, "Amount" DECIMAL(18,2));
                CREATE TABLE IF NOT EXISTS "OrderItems" ("OrderID" VARCHAR(50), "LineNumber" INTEGER, "ProductID" VARCHAR(50), "Quantity" INTEGER, "Amount" DECIMAL(18,2));
                
                INSERT INTO "Employees" ("EmployeeID", "EmployeeName", "Username", "Password", "Role") VALUES ('E001', 'Admin', 'admin', '123456', 'ADMIN'), ('E002', 'Nhân viên Sales', 'sales', '123456', 'SALES') ON CONFLICT ("EmployeeID") DO NOTHING;
                INSERT INTO "Customers" ("CustomerID", "CustomerName") VALUES ('C001', 'Công ty ABC'), ('C002', 'Công ty XYZ'), ('C003', 'Công ty 123') ON CONFLICT ("CustomerID") DO NOTHING;
                INSERT INTO "Products" ("ProductID", "ProductName", "UnitCode") VALUES ('P001', 'Sản phẩm A', 'EA'), ('P002', 'Sản phẩm B', 'EA'), ('P003', 'Sản phẩm C', 'EA') ON CONFLICT ("ProductID") DO NOTHING;
            `;
            await pgPool.query(setupSql);
            console.log("✅ Cấu trúc Database PostgreSQL đã sẵn sàng!");

        } catch (err) {
            console.error("\n🔴 [LỖI] Không thể kết nối PostgreSQL:", err.message);
        }
    } else {
        // Chế độ Local: Dùng SQL Server
        try {
            await sql.connect(dbConfig);
            console.log("\n🟢 [THÀNH CÔNG] Đã kết nối tới Database SQL Server (IP: " + dbConfig.server + ")");
        } catch (err) {
            console.error("\n🔴 [LỖI NGHIÊM TRỌNG] Không thể kết nối SQL Server tại IP:", dbConfig.server);
            console.error("Chi tiết lỗi:", err.message);
        }
    }
    
    app.listen(PORT, () => {
        console.log(`🚀 Hệ thống đã sẵn sàng! (${usePostgres ? 'PostgreSQL - Render' : 'SQL Server - Local'})`);
        console.log(`👉 Hãy mở trình duyệt và truy cập: http://localhost:${PORT}`);
    });
}

startServer();
