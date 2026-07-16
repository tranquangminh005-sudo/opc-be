const sql = require('mssql');
async function run() {
    try {
        const pool = await sql.connect({
            user: 'sa', password: '123456', server: 'localhost', database: 'opc',
            options: { encrypt: false, trustServerCertificate: true }
        });
        
        const empId = '8000000170';
        const dieuKienLoc = `WHERE EmployeeID = '${empId}'`;
        
        const kpiResult = await pool.query(`
            SELECT 
                COUNT(OrderID) as TotalOrders
            FROM Orders
            ${dieuKienLoc}
        `);
        console.log("Using pool.query with string:", kpiResult.recordset[0].TotalOrders);
        
        const kpiResultTag = await pool.query`
            SELECT 
                COUNT(OrderID) as TotalOrders
            FROM Orders
            ${dieuKienLoc}
        `;
        console.log("Using pool.query tagged template:", kpiResultTag.recordset[0].TotalOrders);
        
    } catch (e) {
        console.error(e.message);
    } finally {
        process.exit();
    }
}
run();
