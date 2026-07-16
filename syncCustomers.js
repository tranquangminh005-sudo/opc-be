const axios = require('axios');
const sql = require('mssql');
const xml2js = require('xml2js');
require('dotenv').config({ path: '../.env' });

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
const SOAP_URL = "https://my427593.businessbydesign.cloud.sap/sap/bc/srt/scs/sap/querycustomerin1"; 
const API_OPC_USERNAME = process.env.SAP_USERNAME;
const API_OPC_PASSWORD = process.env.SAP_PASSWORD;

async function syncCustomers() {
    let pool;
    try {
        pool = await sql.connect(dbConfig);
        console.log("🟢 Đã kết nối Database thành công!");

        // Tự động nâng cấp bảng Customers nếu chưa có các cột mới
        try {
            await pool.query(`
                IF COL_LENGTH('Customers', 'Email') IS NULL ALTER TABLE Customers ADD Email VARCHAR(255);
                IF COL_LENGTH('Customers', 'ContactName') IS NULL ALTER TABLE Customers ADD ContactName NVARCHAR(255);
                IF COL_LENGTH('Customers', 'DunsID') IS NULL ALTER TABLE Customers ADD DunsID VARCHAR(50);
                IF COL_LENGTH('Customers', 'DiscountCode') IS NULL ALTER TABLE Customers ADD DiscountCode VARCHAR(50);
                IF COL_LENGTH('Customers', 'LastSyncDate') IS NULL ALTER TABLE Customers ADD LastSyncDate DATETIME;
            `);
            console.log("✅ Đã kiểm tra và nâng cấp cấu trúc bảng Customers.");
        } catch (e) {
            console.log("Bỏ qua bước tạo cột (Có thể cột đã tồn tại).");
        }

        let hasMoreHits = true;  
        let lastObjectID = null; 
        let pageCount = 1;       
        let totalProcessed = 0;  

        while (hasMoreHits) {
            console.log(`\n⏳ Đang tải Danh bạ Khách hàng - Trang thứ ${pageCount} (Tối đa 100 khách/trang)...`);

            let paginationXml = '';
            if (lastObjectID) {
                paginationXml = `<LastReturnedObjectID>${lastObjectID}</LastReturnedObjectID>`;
            }

            // Gửi lệnh lấy Khách hàng (Lấy Full Name mặc định)
            const soapRequestXml = `
            <soapenv:Envelope xmlns:soapenv="http://schemas.xmlsoap.org/soap/envelope/" xmlns:n0="http://sap.com/xi/SAPGlobal20/Global">
               <soapenv:Header/>
               <soapenv:Body>
                  <n0:CustomerByElementsQuery_sync>
                     <CustomerSelectionByElements>
                     </CustomerSelectionByElements>
                     <ProcessingConditions>
                        <QueryHitsUnlimitedIndicator>false</QueryHitsUnlimitedIndicator>
                        <QueryHitsMaximumNumberValue>100</QueryHitsMaximumNumberValue>
                        ${paginationXml}
                     </ProcessingConditions>
                  </n0:CustomerByElementsQuery_sync>
               </soapenv:Body>
            </soapenv:Envelope>`;

            const response = await axios.post(SOAP_URL, soapRequestXml, {
                auth: { username: API_OPC_USERNAME, password: API_OPC_PASSWORD },
                headers: { 'Content-Type': 'text/xml; charset=utf-8' }
            });

            const parser = new xml2js.Parser({ explicitArray: false, ignoreAttrs: true, tagNameProcessors: [xml2js.processors.stripPrefix] });
            const result = await parser.parseStringPromise(response.data);
            
            let responseSync = result.Envelope.Body.CustomerByElementsResponse_sync;
            
            let processingConditions = responseSync.ProcessingConditions;
            hasMoreHits = (processingConditions?.MoreHitsAvailableIndicator === 'true');
            lastObjectID = processingConditions?.LastReturnedObjectID;

            let customers = responseSync.Customer;
            
            if (!customers) {
                console.log("⚠️ Trang này không có dữ liệu mới. Ngắt vòng lặp!");
                break; 
            }
            if (!Array.isArray(customers)) customers = [customers];

            // YÊU CẦU 2: LẤY CHIẾT KHẤU BỔ SUNG CHO CÁC KHÁCH HÀNG NÀY (Vì SAP không trả về cùng nhau)
            let idListXml = customers.map(c => `<SelectionByInternalID><InclusionExclusionCode>I</InclusionExclusionCode><IntervalBoundaryTypeCode>1</IntervalBoundaryTypeCode><LowerBoundaryInternalID>${c.InternalID}</LowerBoundaryInternalID></SelectionByInternalID>`).join('');
            
            const soapRequestXml2 = `
            <soapenv:Envelope xmlns:soapenv="http://schemas.xmlsoap.org/soap/envelope/" xmlns:n0="http://sap.com/xi/SAPGlobal20/Global">
               <soapenv:Header/>
               <soapenv:Body>
                  <n0:CustomerByElementsQuery_sync>
                     <CustomerSelectionByElements>
                        ${idListXml}
                     </CustomerSelectionByElements>
                     <ProcessingConditions>
                        <QueryHitsUnlimitedIndicator>false</QueryHitsUnlimitedIndicator>
                        <QueryHitsMaximumNumberValue>100</QueryHitsMaximumNumberValue>
                     </ProcessingConditions>
                     <RequestedElements customerTransmissionRequestCode="2">
                        <Customer salesArrangementTransmissionRequestCode="1" />
                     </RequestedElements>
                  </n0:CustomerByElementsQuery_sync>
               </soapenv:Body>
            </soapenv:Envelope>`;
            
            const response2 = await axios.post(SOAP_URL, soapRequestXml2, {
                auth: { username: API_OPC_USERNAME, password: API_OPC_PASSWORD },
                headers: { 'Content-Type': 'text/xml; charset=utf-8' }
            });
            const result2 = await parser.parseStringPromise(response2.data);
            let customers2 = result2.Envelope.Body.CustomerByElementsResponse_sync?.Customer || [];
            if (!Array.isArray(customers2)) customers2 = [customers2];
            
            let mapDiscount = {};
            for (let c of customers2) {
                if (c && c.SalesArrangement) {
                    let salesArr = c.SalesArrangement;
                    if (Array.isArray(salesArr)) salesArr = salesArr[0];
                    mapDiscount[c.InternalID] = salesArr.CashDiscountTermsCode || '';
                }
            }

            console.log(`📦 Bóc được ${customers.length} khách hàng. Bắt đầu lưu...`);

            for (let cust of customers) {
                let customerID = cust.InternalID;
                let customerName = cust.Organisation?.FirstLineName || (cust.Person?.GivenName ? cust.Person.GivenName + ' ' + (cust.Person.FamilyName||'') : undefined) || 'Khách hàng vô danh';
                let dunsID = cust.DunAndBradstreetNumberID || '';
                
                let email = '';
                let phone = '';
                if (cust.AddressInformation && cust.AddressInformation.Address) {
                    let address = cust.AddressInformation.Address;
                    if (Array.isArray(address)) address = address[0];
                    email = address.EmailURI || '';
                    if (address.Telephone) {
                         let tel = Array.isArray(address.Telephone) ? address.Telephone[0] : address.Telephone;
                         phone = tel.FormattedNumberDescription || tel.SubscriberID || '';
                    }
                }

                let contactName = '';
                if (cust.ContactPerson) {
                    let contact = cust.ContactPerson;
                    if (Array.isArray(contact)) contact = contact[0];
                    contactName = `${contact.GivenName || ''} ${contact.FamilyName || ''}`.trim();
                }

                let discountCode = mapDiscount[customerID] || '';

                if (customerID) {
                    await pool.request()
                        .input('cid', sql.VarChar, customerID)
                        .input('cname', sql.NVarChar, customerName)
                        .input('email', sql.VarChar, email)
                        .input('phone', sql.VarChar, phone)
                        .input('cperson', sql.NVarChar, contactName)
                        .input('duns', sql.VarChar, dunsID)
                        .input('discount', sql.VarChar, discountCode)
                        .query(`
                            IF EXISTS (SELECT 1 FROM Customers WHERE CustomerID = @cid)
                                UPDATE Customers 
                                SET CustomerName = @cname, Email = @email, Phone = @phone, ContactName = @cperson, DunsID = @duns, DiscountCode = @discount, LastSyncDate = GETDATE()
                                WHERE CustomerID = @cid;
                            ELSE
                                INSERT INTO Customers (CustomerID, CustomerName, Email, Phone, ContactName, DunsID, DiscountCode, LastSyncDate) 
                                VALUES (@cid, @cname, @email, @phone, @cperson, @duns, @discount, GETDATE());
                        `);
                }
                totalProcessed++;
            }
            
            console.log(`✅ Xong trang thứ ${pageCount}. (Lũy kế: ${totalProcessed} khách hàng)`);
            pageCount++; 
            
            console.log("Nghỉ 2 giây để tránh quá tải SAP...");
            await new Promise(resolve => setTimeout(resolve, 2000));
        } 

        console.log(`\n🎉 HOÀN TẤT TẤT CẢ! Đã đồng bộ ${totalProcessed} khách hàng vào danh bạ!`);
        process.exit(0);

    } catch (error) {
        console.error("❌ Lỗi đồng bộ:", error.message);
        if (error.response) {
             console.error("Chi tiết lỗi từ SAP:", error.response.data);
        }
        process.exit(1);
    }
}

syncCustomers();