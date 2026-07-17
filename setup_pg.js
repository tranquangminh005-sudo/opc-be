// Script tạo bảng trên PostgreSQL Render
// Chạy: node setup_pg.js

require('dotenv').config({ path: '.env' });
const { Pool } = require('pg');

const pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    ssl: { rejectUnauthorized: false }
});

async function setup() {
    console.log("🔧 Đang tạo các bảng trên PostgreSQL...\n");

    try {
        // Bảng Employees
        await pool.query(`
            CREATE TABLE IF NOT EXISTS "Employees" (
                "EmployeeID" VARCHAR(50) PRIMARY KEY,
                "EmployeeName" VARCHAR(200),
                "Username" VARCHAR(100),
                "Password" VARCHAR(100),
                "Role" VARCHAR(50)
            )
        `);
        console.log("✅ Bảng Employees - OK");

        // Bảng Customers
        await pool.query(`
            CREATE TABLE IF NOT EXISTS "Customers" (
                "CustomerID" VARCHAR(50) PRIMARY KEY,
                "CustomerName" VARCHAR(200),
                "Email" VARCHAR(200),
                "Phone" VARCHAR(50),
                "ContactName" VARCHAR(200),
                "DunsID" VARCHAR(50),
                "DiscountCode" VARCHAR(50),
                "LastSyncDate" TIMESTAMP
            )
        `);
        console.log("✅ Bảng Customers - OK");

        // Bảng Discounts
        await pool.query(`
            CREATE TABLE IF NOT EXISTS "Discounts" (
                "DiscountCode" VARCHAR(50) PRIMARY KEY,
                "DiscountName" VARCHAR(200),
                "DiscountPercent" DECIMAL(5,2)
            )
        `);
        console.log("✅ Bảng Discounts - OK");

        // Bảng Products
        await pool.query(`
            CREATE TABLE IF NOT EXISTS "Products" (
                "ProductID" VARCHAR(50) PRIMARY KEY,
                "ProductName" VARCHAR(200),
                "UnitCode" VARCHAR(50)
            )
        `);
        console.log("✅ Bảng Products - OK");

        // Bảng Orders
        await pool.query(`
            CREATE TABLE IF NOT EXISTS "Orders" (
                "OrderID" VARCHAR(50) PRIMARY KEY,
                "CustomerID" VARCHAR(50),
                "EmployeeID" VARCHAR(50),
                "PostingDate" TIMESTAMP,
                "OrderDate" TIMESTAMP,
                "OrderStatus" VARCHAR(50),
                "DistributionChannel" VARCHAR(100),
                "TotalRevenue" DECIMAL(18,2),
                "SyncDate" TIMESTAMP,
                "Status" VARCHAR(50)
            )
        `);
        console.log("✅ Bảng Orders - OK");

        // Bảng OrderDetails
        await pool.query(`
            CREATE TABLE IF NOT EXISTS "OrderDetails" (
                "OrderID" VARCHAR(50),
                "ProductID" VARCHAR(50),
                "Quantity" INTEGER,
                "Amount" DECIMAL(18,2)
            )
        `);
        console.log("✅ Bảng OrderDetails - OK");

        // Bảng OrderItems
        await pool.query(`
            CREATE TABLE IF NOT EXISTS "OrderItems" (
                "OrderID" VARCHAR(50),
                "LineNumber" INTEGER,
                "ProductID" VARCHAR(50),
                "Quantity" INTEGER,
                "Amount" DECIMAL(18,2)
            )
        `);
        console.log("✅ Bảng OrderItems - OK");

        // Thêm dữ liệu mẫu cho Employees (để test đăng nhập)
        await pool.query(`
            INSERT INTO "Employees" ("EmployeeID", "EmployeeName", "Username", "Password", "Role")
            VALUES 
                ('E001', 'Admin', 'admin', '123456', 'ADMIN'),
                ('E002', 'Nhân viên Sales', 'sales', '123456', 'SALES')
            ON CONFLICT ("EmployeeID") DO NOTHING
        `);
        console.log("✅ Dữ liệu mẫu Employees - OK");

        // Thêm dữ liệu mẫu cho Customers
        await pool.query(`
            INSERT INTO "Customers" ("CustomerID", "CustomerName")
            VALUES 
                ('C001', 'Công ty ABC'),
                ('C002', 'Công ty XYZ'),
                ('C003', 'Công ty 123')
            ON CONFLICT ("CustomerID") DO NOTHING
        `);
        console.log("✅ Dữ liệu mẫu Customers - OK");

        // Thêm dữ liệu mẫu cho Products
        await pool.query(`
            INSERT INTO "Products" ("ProductID", "ProductName", "UnitCode")
            VALUES 
                ('P001', 'Sản phẩm A', 'EA'),
                ('P002', 'Sản phẩm B', 'EA'),
                ('P003', 'Sản phẩm C', 'EA')
            ON CONFLICT ("ProductID") DO NOTHING
        `);
        console.log("✅ Dữ liệu mẫu Products - OK");

        console.log("\n🎉 TẤT CẢ CÁC BẢNG ĐÃ ĐƯỢC TẠO THÀNH CÔNG!");
        console.log("👉 Bây giờ sếp có thể chạy: node server.js");

    } catch (err) {
        console.error("❌ Lỗi:", err.message);
    } finally {
        await pool.end();
    }
}

setup();
