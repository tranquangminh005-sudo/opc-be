const sql = require('mssql');
const dbConfig = { user: 'sa', password: '123456', server: 'localhost', port: 1433, database: 'opc', options: { encrypt: false, trustServerCertificate: true } };
async function test() {
  try {
    const pool = await sql.connect(dbConfig);
    const dieuKienLoc = "WHERE O.EmployeeID = 'ADMIN_01'";
    const productData = await pool.query(`
            SELECT TOP 10 P.ProductName, SUM(OD.Quantity) as TotalQuantity
            FROM OrderDetails OD
            JOIN Orders O ON OD.OrderID = O.OrderID
            JOIN Products P ON OD.ProductID = P.ProductID
            ${dieuKienLoc}
            GROUP BY P.ProductName
            ORDER BY TotalQuantity DESC
        `);
    console.log('Success productData:', productData.recordset.length);
    process.exit(0);
  } catch(e) { console.error('Error:', e.message); process.exit(1); }
}
test();
