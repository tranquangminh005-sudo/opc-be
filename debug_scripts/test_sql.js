const sql = require('mssql');
async function run() {
    try {
        const pool = await sql.connect({
            user: 'sa', password: '123456', server: 'localhost', database: 'opc',
            options: { encrypt: false, trustServerCertificate: true }
        });
        
        const empId = '8000000170';
        let dieuKienLoc = `WHERE EmployeeID = '${empId}'`;
        
        console.log("Querying recentOrders...");
        const recentOrders = await pool.query(`
            SELECT TOP 5 O.OrderID, O.PostingDate, C.CustomerName, O.TotalRevenue, O.OrderStatus, O.DistributionChannel, E.EmployeeName
            FROM Orders O
            LEFT JOIN Customers C ON O.CustomerID = C.CustomerID
            LEFT JOIN Employees E ON O.EmployeeID = E.EmployeeID
            ${dieuKienLoc}
            ORDER BY O.PostingDate DESC
        `);
        console.log("Success! Returned", recentOrders.recordset.length, "rows.");
    } catch (e) {
        console.error("SQL ERROR:", e.message);
    } finally {
        process.exit();
    }
}
run();
