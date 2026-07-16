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

// 2. CẤU HÌNH API KẾT NỐI SAP
const SOAP_URL = "https://my427593.businessbydesign.cloud.sap/sap/bc/srt/scs/sap/querysalesorderin3";
const API_OPC_USERNAME = '_OPC1';
const API_OPC_PASSWORD = 'itOpc@560110';

// --- TỪ ĐIỂN DỊCH TRẠNG THÁI SAP SANG TIẾNG VIỆT ---
const statusMap = {
    "1": "Đang soạn thảo",
    "2": "Mở / Chờ duyệt",
    "3": "Đã duyệt / Đang xử lý",
    "4": "Hoàn thành",
    "5": "Đã hủy",
    "6": "Đã đóng"
};

async function syncOrders() {
    let pool;
    try {
        pool = await sql.connect(dbConfig);
        console.log("🟢 Đã kết nối Database thành công!");

        let hasMoreHits = true;  // Cờ hiệu phân trang của SAP
        let lastObjectID = null; // Thẻ đánh dấu để lấy trang tiếp theo
        let pageCount = 1;       // Biến đếm số trang
        let totalProcessed = 0;  // Biến đếm tổng số đơn đã hút

        // ==========================================
        // VÒNG LẶP HÚT DỮ LIỆU LIÊN TỤC (PAGINATION)
        // ==========================================
        while (hasMoreHits) {
            console.log(`\n⏳ Đang tải Trang thứ ${pageCount} từ SAP (Tối đa 500 đơn/trang)...`);

            // Gắn thẻ đánh dấu nếu đang ở trang 2 trở lên
            let paginationXml = '';
            if (lastObjectID) {
                paginationXml = `<LastReturnedObjectID>${lastObjectID}</LastReturnedObjectID>`;
            }

            // Gửi lệnh lấy lịch sử đơn hàng từ 2020
            const soapRequestXml = `
            <soapenv:Envelope xmlns:soapenv="http://schemas.xmlsoap.org/soap/envelope/" xmlns:n0="http://sap.com/xi/SAPGlobal20/Global">
               <soapenv:Header/>
               <soapenv:Body>
                  <n0:SalesOrderByElementsQuery_sync>
                     <SalesOrderSelectionByElements>
                        <SelectionByLastChangedDate>
                           <InclusionExclusionCode>I</InclusionExclusionCode>
                           <IntervalBoundaryTypeCode>8</IntervalBoundaryTypeCode>
                           <LowerBoundaryDateTime>2024-01-01T00:00:00.000Z</LowerBoundaryDateTime>
                        </SelectionByLastChangedDate>
                     </SalesOrderSelectionByElements>
                     <ProcessingConditions>
                        <QueryHitsUnlimitedIndicator>false</QueryHitsUnlimitedIndicator>
                        <QueryHitsMaximumNumberValue>300</QueryHitsMaximumNumberValue>
                        ${paginationXml}
                     </ProcessingConditions>
                  </n0:SalesOrderByElementsQuery_sync>
               </soapenv:Body>
            </soapenv:Envelope>`;

            let response = null;
            let retries = 3;
            while (retries > 0) {
                try {
                    response = await axios.post(SOAP_URL, soapRequestXml, {
                        auth: { username: API_OPC_USERNAME, password: API_OPC_PASSWORD },
                        headers: { 'Content-Type': 'text/xml; charset=utf-8' },
                        timeout: 60000 // Thêm timeout 60s
                    });
                    break; // Nếu thành công thì thoát vòng lặp retry
                } catch (err) {
                    console.log(`⚠️ Lỗi mạng (ECONNRESET/Timeout). Đang thử lại... (Còn ${retries - 1} lần)`);
                    retries--;
                    if (retries === 0) throw err;
                    await new Promise(res => setTimeout(res, 5000)); // Đợi 5s rồi thử lại
                }
            }

            // Phân tích mã XML trả về
            const parser = new xml2js.Parser({ explicitArray: false, ignoreAttrs: true, tagNameProcessors: [xml2js.processors.stripPrefix] });
            const result = await parser.parseStringPromise(response.data);
            
            let responseSync = result.Envelope.Body.SalesOrderByElementsResponse_sync;
            
            // Xử lý cơ chế Phân trang
            let processingConditions = responseSync.ProcessingConditions;
            hasMoreHits = (processingConditions?.MoreHitsAvailableIndicator === 'true');
            lastObjectID = processingConditions?.LastReturnedObjectID;

            let sapOrders = responseSync.SalesOrder;
            
            if (!sapOrders) {
                console.log("⚠️ Trang này không có dữ liệu mới. Ngắt vòng lặp!");
                break; 
            }
            if (!Array.isArray(sapOrders)) sapOrders = [sapOrders];

            console.log(`📦 Bóc được ${sapOrders.length} hoá đơn. Bắt đầu đẩy vào SQL...`);

            // Nghỉ 2 giây để tránh làm nghẽn server SAP
            console.log("Nghỉ 2 giây để tránh quá tải SAP...");
            await new Promise(resolve => setTimeout(resolve, 2000));

            // ==========================================
            // VÒNG LẶP LƯU TỪNG ĐƠN HÀNG VÀO DATABASE
            // ==========================================
            for (let order of sapOrders) {
                let orderID = order.ID;
                
                // 1. Trích xuất thông tin Khách hàng và Nhân viên
                let customerID = order.AccountParty?.PartyID || 'UNKNOWN';
                let customerName = order.AccountParty?.Address?.DisplayName?.FormattedName || 'Khách hàng vô danh';
                let empID = order.EmployeeResponsibleParty?.PartyID || '';
                let empName = order.EmployeeResponsibleParty?.Address?.DisplayName?.FormattedName || order.EmployeeResponsibleParty?.Address?.Name?.Name?.FirstLineName || 'Nhân viên chưa rõ';

                let orderDate = order.PostingDate || order.CreationDateTime || new Date().toISOString();
                
                // 2. Trích xuất Trạng thái Đơn hàng
                let orderStatus = order.Status?.ReleaseStatusName || order.Status?.ItemListCustomerOrderLifeCycleStatusName || order.Status?.ApprovalStatusName || 'Unknown';
                if (orderStatus === 'Released' || orderStatus === '3' || orderStatus === 'Approval not Necessary') orderStatus = "Đã duyệt / Đang xử lý";
                else if (orderStatus === 'Completed' || orderStatus === '4') orderStatus = "Hoàn thành";
                else if (orderStatus === 'In Process' || orderStatus === '2') orderStatus = "Đang xử lý / Chờ duyệt";
                else if (orderStatus === 'Cancelled' || orderStatus === '5' || orderStatus === 'Canceled') orderStatus = "Đã hủy";
                
                let distributionChannel = order.SalesAndServiceBusinessArea?.DistributionChannelCode || 'Unknown';
                
                let mainTotals = order.PriceAndTaxCalculation?.MainTotal;
                if (mainTotals && !Array.isArray(mainTotals)) mainTotals = [mainTotals];
                
                let totalRevObj = mainTotals?.find(t => t.Description === 'Total' || t.Description === 'Total Value' || t.Description?.includes('Tổng') || String(t.MajorLevelOrdinalNumberValue) === '100');
                if (!totalRevObj && mainTotals && mainTotals.length > 0) {
                    totalRevObj = mainTotals.reduce((max, obj) => parseFloat(max.CalculatedAmount || 0) > parseFloat(obj.CalculatedAmount || 0) ? max : obj);
                }
                let netValueObj = mainTotals?.find(t => t.Description === 'Net Value' || t.Description === 'Total Net Value' || t.Description?.includes('Net') || String(t.MajorLevelOrdinalNumberValue) === '80');
                
                let totalRev = parseFloat(totalRevObj?.CalculatedAmount || 0);
                
                // Lưu Khách hàng mới (nếu chưa có)
                if(customerID && customerID !== '') {
                    await pool.request().input('cid', sql.VarChar, customerID).input('cname', sql.NVarChar, customerName).query(`
                        IF NOT EXISTS (SELECT 1 FROM Customers WHERE CustomerID = @cid)
                            INSERT INTO Customers (CustomerID, CustomerName) VALUES (@cid, @cname)
                        ELSE
                            UPDATE Customers SET CustomerName = @cname WHERE CustomerID = @cid;
                    `);
                }
                
                // Lưu Nhân viên mới (nếu chưa có)
                if(empID && empID !== '') {
                    await pool.request().input('eid', sql.VarChar, empID).input('ename', sql.NVarChar, empName).query(`
                        IF NOT EXISTS (SELECT 1 FROM Employees WHERE EmployeeID = @eid)
                            INSERT INTO Employees (EmployeeID, EmployeeName) VALUES (@eid, @ename)
                        ELSE
                            UPDATE Employees SET EmployeeName = @ename WHERE EmployeeID = @eid;
                    `);
                }

                // 3. Trích xuất Thông tin Doanh thu và Giao hàng
                let currency = order.PricingTerms?.CurrencyCode || 'VND';
                let netValue = parseFloat(netValueObj?.CalculatedAmount || totalRev || 0);
                
                let taxDetails = order.PriceAndTaxCalculation?.ProductTaxDetails?.ProductTax || order.PriceAndTaxCalculation?.ProductTaxDetails?.TransactionCurrencyProductTax;
                let taxAmount = parseFloat(taxDetails?.Amount || 0);
                if (taxAmount === 0) taxAmount = Math.max(0, parseFloat(totalRev) - parseFloat(netValue));
                
                let salesOrg = order.SalesAndServiceBusinessArea?.SalesOrganisationID || '';
                let delivPriority = order.DeliveryTerms?.DeliveryPriorityCode || '';
                let incoterms = order.DeliveryTerms?.Incoterms?.ClassificationCode || '';

                // Bắn dữ liệu vào bảng Orders
                await pool.request()
                    .input('oid', sql.VarChar, orderID)
                    .input('cid', sql.VarChar, customerID)
                    .input('eid', sql.VarChar, empID)
                    .input('pdate', sql.DateTime, orderDate)
                    .input('status', sql.NVarChar, orderStatus)
                    .input('dist', sql.NVarChar, distributionChannel)
                    .input('rev', sql.Float, parseFloat(totalRev))
                    .input('curr', sql.NVarChar, currency)
                    .input('netv', sql.Decimal(18,2), netValue)
                    .input('tax', sql.Decimal(18,2), taxAmount)
                    .input('sorg', sql.NVarChar, salesOrg)
                    .input('dpri', sql.NVarChar, delivPriority)
                    .input('inco', sql.NVarChar, incoterms)
                    .input('aname', sql.NVarChar, customerName)
                    .query(`
                        IF EXISTS (SELECT 1 FROM Orders WHERE OrderID = @oid)
                            UPDATE Orders 
                            SET CustomerID=@cid, EmployeeID=@eid, PostingDate=@pdate, OrderStatus=@status, 
                                DistributionChannel=@dist, TotalRevenue=@rev, SyncDate=GETDATE(),
                                Currency=@curr, NetValue=@netv, TaxAmount=@tax, SalesOrganization=@sorg, 
                                DeliveryPriority=@dpri, Incoterms=@inco, AccountName=@aname 
                            WHERE OrderID=@oid;
                        ELSE
                            INSERT INTO Orders (OrderID, CustomerID, EmployeeID, PostingDate, OrderStatus, DistributionChannel, TotalRevenue, SyncDate, Currency, NetValue, TaxAmount, SalesOrganization, DeliveryPriority, Incoterms, AccountName) 
                            VALUES (@oid, @cid, @eid, @pdate, @status, @dist, @rev, GETDATE(), @curr, @netv, @tax, @sorg, @dpri, @inco, @aname)
                    `);

                // 4. Trích xuất chi tiết từng Hộp thuốc (Bảng OrderItems)
                let items = order.Item;
                if (items) {
                    if (!Array.isArray(items)) items = [items];
                    
                    // Xóa chi tiết cũ đi để nạp lại mới (phòng trường hợp đơn hàng bị sửa đổi)
                    await pool.request().input('oid', sql.VarChar, orderID).query(`DELETE FROM OrderItems WHERE OrderID = @oid`);

                    for (let item of items) {
                        let productID = item.ItemProduct?.ProductID || 'UNKNOWN_PROD';
                        let productDesc = item.Description || item.ItemProduct?.ProductInternalID || 'Không có tên';
                        let lineNumber = item.ID || 10; 
                        
                        let schedLine = Array.isArray(item.ItemScheduleLine) ? item.ItemScheduleLine[0] : item.ItemScheduleLine;
                        let quantity = parseFloat(schedLine?.Quantity?._ || schedLine?.Quantity || 1);
                        let unit = schedLine?.QuantityTypeCode || 'EA';
                        
                        // Lấy thành tiền và suy ngược ra Đơn giá
                        let netValueItem = parseFloat(item.PriceAndTaxCalculationItem?.ItemMainTotal?.CalculatedAmount || 0);
                        let netPrice = quantity > 0 ? (netValueItem / quantity) : netValueItem;
                        let taxCode = item.PriceAndTaxCalculationItem?.ItemProductTaxDetails?.TransactionCurrencyProductTax?.EventTypeCode || '';

                        // Lưu tên Sản phẩm (Thuốc) mới vào từ điển
                        await pool.request()
                            .input('pid', sql.VarChar, productID)
                            .input('pname', sql.NVarChar, productDesc) 
                            .query(`
                                IF NOT EXISTS (SELECT 1 FROM Products WHERE ProductID = @pid)
                                    INSERT INTO Products (ProductID, ProductName) VALUES (@pid, @pname)
                            `);

                        // Bắn dữ liệu vào bảng OrderItems
                        await pool.request()
                            .input('oid', sql.VarChar, orderID)
                            .input('lin', sql.Int, parseInt(lineNumber))
                            .input('pid', sql.VarChar, productID)
                            .input('pdesc', sql.NVarChar, productDesc)
                            .input('qty', sql.Decimal(18,2), quantity)
                            .input('unit', sql.NVarChar, unit)
                            .input('nprice', sql.Decimal(18,2), netPrice)
                            .input('nval', sql.Decimal(18,2), netValueItem)
                            .input('tax', sql.NVarChar, taxCode)
                            .query(`
                                INSERT INTO OrderItems (OrderID, LineNumber, ProductID, ProductDesc, Quantity, Unit, NetPrice, NetValue, TaxCode)
                                VALUES (@oid, @lin, @pid, @pdesc, @qty, @unit, @nprice, @nval, @tax)
                            `);
                    }
                }
                totalProcessed++;
            }
            
            console.log(`✅ Xong trang thứ ${pageCount}. (Lũy kế: ${totalProcessed} đơn)`);
            pageCount++; 
            
        } 

        console.log(`\n🎉 HOÀN TẤT TẤT CẢ! Tổng cộng đã hút sạch ${totalProcessed} đơn hàng từ SAP!`);
        process.exit(0);

    } catch (error) {
        console.error("❌ Lỗi đồng bộ:", error.message);
        if (error.response) {
             console.error("Chi tiết lỗi từ SAP:", error.response.data);
        }
        process.exit(1);
    }
}

syncOrders();