const axios = require('axios');
const xml2js = require('xml2js');
const sql = require('mssql');

const SOAP_URL = "https://my427593.businessbydesign.cloud.sap/sap/bc/srt/scs/sap/querysalesorderin3";
const API_OPC_USERNAME = 'opccnna002';
const API_OPC_PASSWORD = 'Welcome2';

const dbConfig = {
    user: 'sa',
    password: '123456',
    server: 'localhost',
    port: 1433,
    database: 'opc',
    options: { encrypt: false, trustServerCertificate: true }
};

const dateRanges = [
    { start: '2024-01-01T00:00:00Z', end: '2024-02-28T23:59:59Z' },
    { start: '2024-03-01T00:00:00Z', end: '2024-04-30T23:59:59Z' },
    { start: '2024-05-01T00:00:00Z', end: '2024-06-30T23:59:59Z' },
    { start: '2024-07-01T00:00:00Z', end: '2024-08-31T23:59:59Z' },
    { start: '2024-09-01T00:00:00Z', end: '2024-10-31T23:59:59Z' },
    { start: '2024-11-01T00:00:00Z', end: '2024-12-31T23:59:59Z' },
    { start: '2025-01-01T00:00:00Z', end: '2025-02-28T23:59:59Z' },
    { start: '2025-03-01T00:00:00Z', end: '2025-04-30T23:59:59Z' },
    { start: '2025-05-01T00:00:00Z', end: '2025-06-30T23:59:59Z' },
    { start: '2025-07-01T00:00:00Z', end: '2025-08-31T23:59:59Z' },
    { start: '2025-09-01T00:00:00Z', end: '2025-10-31T23:59:59Z' },
    { start: '2025-11-01T00:00:00Z', end: '2025-12-31T23:59:59Z' },
    { start: '2026-01-01T00:00:00Z', end: '2026-02-28T23:59:59Z' },
    { start: '2026-03-01T00:00:00Z', end: '2026-04-30T23:59:59Z' },
    { start: '2026-05-01T00:00:00Z', end: '2026-06-30T23:59:59Z' },
    { start: '2026-07-01T00:00:00Z', end: '2026-08-31T23:59:59Z' }
];

async function syncOrders() {
    let pool;
    try {
        pool = await sql.connect(dbConfig);
        const parser = new xml2js.Parser({ explicitArray: false, ignoreAttrs: true, tagNameProcessors: [xml2js.processors.stripPrefix] });

        for (let range of dateRanges) {
            console.log(`\n⏳ Đang lấy hoá đơn từ ${range.start} đến ${range.end}...`);
            const soapRequestXml = `
            <soapenv:Envelope xmlns:soapenv="http://schemas.xmlsoap.org/soap/envelope/" xmlns:n0="http://sap.com/xi/SAPGlobal20/Global">
               <soapenv:Header/>
               <soapenv:Body>
                  <n0:SalesOrderByElementsQuery_sync>
                     <SalesOrderSelectionByElements>
                        <SelectionByLastChangedDate>
                           <InclusionExclusionCode>I</InclusionExclusionCode>
                           <IntervalBoundaryTypeCode>3</IntervalBoundaryTypeCode>
                           <LowerBoundaryDateTime>${range.start}</LowerBoundaryDateTime>
                           <UpperBoundaryDateTime>${range.end}</UpperBoundaryDateTime>
                        </SelectionByLastChangedDate>
                     </SalesOrderSelectionByElements>
                     <ProcessingConditions>
                        <QueryHitsUnlimitedIndicator>false</QueryHitsUnlimitedIndicator>
                        <QueryHitsMaximumNumberValue>2000</QueryHitsMaximumNumberValue>
                     </ProcessingConditions>
                  </n0:SalesOrderByElementsQuery_sync>
               </soapenv:Body>
            </soapenv:Envelope>`;

            try {
                const response = await axios.post(SOAP_URL, soapRequestXml, {
                    auth: { username: API_OPC_USERNAME, password: API_OPC_PASSWORD },
                    headers: { 'Content-Type': 'text/xml; charset=utf-8' },
                    timeout: 300000 // 5 minutes timeout
                });

                const result = await parser.parseStringPromise(response.data);
                const queryRes = result.Envelope.Body.SalesOrderByElementsResponse_sync;
                
                let orders = queryRes.SalesOrder || [];
                if (!Array.isArray(orders)) orders = [orders];
                orders = orders.filter(o => o && o.ID);

                console.log(`✅ Tìm thấy ${orders.length} hoá đơn. Bắt đầu lưu...`);
                let count = 0;
                for (let order of orders) {
                    try {
                        let orderID = order.ID;
                        let customerID = order.AccountParty?.PartyID || order.BuyerParty?.PartyID || '';
                        let customerName = order.AccountParty?.Address?.DisplayName?.FormattedName || order.BuyerParty?.Name || 'Khách hàng không tên';
                        let postingDate = order.PostingDate || new Date().toISOString();
                        let orderStatus = order.ProcessingStatusCode || order.LifeCycleStatusCode || 'Unknown';
                        let distributionChannel = order.SalesAndServiceBusinessArea?.DistributionChannelCode || 'Unknown';
                        let totalRev = order.PriceAndTaxCalculation?.MainTotal?.CalculatedAmount || 0;

                        // Extract Seller (Employee)
                        let empID = order.EmployeeResponsibleParty?.PartyID || '';
                        let empName = order.EmployeeResponsibleParty?.Address?.DisplayName?.FormattedName || order.EmployeeResponsibleParty?.Address?.Name?.Name?.FirstLineName || 'Nhân viên chưa rõ';

                        if(customerID && customerID !== '') {
                            await pool.request().input('cid', sql.VarChar, customerID).input('cname', sql.NVarChar, customerName).query(`
                                IF NOT EXISTS (SELECT 1 FROM Customers WHERE CustomerID = @cid)
                                    INSERT INTO Customers (CustomerID, CustomerName) VALUES (@cid, @cname)
                                ELSE
                                    UPDATE Customers SET CustomerName = @cname WHERE CustomerID = @cid;
                            `);
                        }
                        
                        if(empID && empID !== '') {
                            await pool.request().input('eid', sql.VarChar, empID).input('ename', sql.NVarChar, empName).query(`
                                IF NOT EXISTS (SELECT 1 FROM Employees WHERE EmployeeID = @eid)
                                    INSERT INTO Employees (EmployeeID, EmployeeName) VALUES (@eid, @ename)
                                ELSE
                                    UPDATE Employees SET EmployeeName = @ename WHERE EmployeeID = @eid;
                            `);
                        }

                        await pool.request()
                            .input('oid', sql.VarChar, orderID)
                            .input('cid', sql.VarChar, customerID)
                            .input('eid', sql.VarChar, empID)
                            .input('pdate', sql.DateTime, new Date(postingDate))
                            .input('status', sql.NVarChar, orderStatus)
                            .input('dist', sql.VarChar, distributionChannel)
                            .input('rev', sql.Decimal, totalRev)
                            .query(`
                                IF NOT EXISTS (SELECT 1 FROM Orders WHERE OrderID = @oid)
                                    INSERT INTO Orders (OrderID, CustomerID, EmployeeID, PostingDate, OrderStatus, DistributionChannel, TotalRevenue, SyncDate) 
                                    VALUES (@oid, @cid, @eid, @pdate, @status, @dist, @rev, GETDATE())
                                ELSE
                                    UPDATE Orders SET CustomerID=@cid, EmployeeID=@eid, PostingDate=@pdate, OrderStatus=@status, DistributionChannel=@dist, TotalRevenue=@rev
                                    WHERE OrderID=@oid;
                            `);

                        let items = Array.isArray(order.Item) ? order.Item : (order.Item ? [order.Item] : []);
                        for (let item of items) {
                            let productID = item.ItemProduct?.ProductInternalID || '';
                            let productName = item.Description || item.ItemProduct?.ProductInternalID || 'Sản phẩm Không tên';
                            let schedLine = Array.isArray(item.ItemScheduleLine) ? item.ItemScheduleLine[0] : item.ItemScheduleLine;
                            let quantity = schedLine?.Quantity || 1;
                            let amount = item.PriceAndTaxCalculationItem?.ItemMainTotal?.CalculatedAmount || item.OrgPrice || 0;

                            await pool.request()
                                .input('pid', sql.VarChar, productID)
                                .input('pname', sql.NVarChar, productName)
                                .input('oid', sql.VarChar, orderID)
                                .input('qty', sql.Int, quantity)
                                .input('amt', sql.Decimal, amount)
                                .query(`
                                    IF NOT EXISTS (SELECT 1 FROM Products WHERE ProductID = @pid)
                                        INSERT INTO Products (ProductID, ProductName) VALUES (@pid, @pname);
                                    
                                    IF NOT EXISTS (SELECT 1 FROM OrderDetails WHERE OrderID = @oid AND ProductID = @pid)
                                        INSERT INTO OrderDetails (OrderID, ProductID, Quantity, UnitPrice, Amount)
                                        VALUES (@oid, @pid, @qty, @amt, @amt)
                                `);
                        }
                        count++;
                    } catch (err) {
                        console.error("Lỗi khi chèn đơn", order?.ID, err.message);
                    }
                }
                console.log(`✅ Lưu thành công ${count}/${orders.length} hoá đơn của giai đoạn này.`);
            } catch (err) {
                console.error("❌ Lỗi gọi SAP hoặc timeout:", err.message);
            }
        }
        console.log("🎉 HOÀN TẤT ĐỒNG BỘ TOÀN BỘ 2024-2025!");
    } catch (error) {
        console.error("❌ Lỗi kết nối CSDL:", error.message);
    } finally {
        if(pool) pool.close();
    }
}
syncOrders();
