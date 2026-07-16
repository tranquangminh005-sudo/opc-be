const axios = require('axios');
const xml2js = require('xml2js');

// --- CẤU HÌNH SAP CỦA BẠN ---
const SAP_URL = "https://my427593.businessbydesign.cloud.sap/sap/bc/srt/scs/sap/queryemployeein";
const SAP_AUTH = { username: 'opccnna002', password: 'Welcome2' };

// --- ĐIỀN PAYLOAD XML BẠN MUỐN TEST VÀO ĐÂY ---
const soapRequestXml = `
<soapenv:Envelope xmlns:soapenv="http://schemas.xmlsoap.org/soap/envelope/" xmlns:n0="http://sap.com/xi/SAPGlobal20/Global">
   <soapenv:Header/>
   <soapenv:Body>
<n0:EmployeeDataByIdentificationQuery_sync xmlns:n0="http://sap.com/xi/SAPGlobal20/Global">
 <EmployeeDataSelectionByIdentification>
  <SelectionByEmployeeID>
   <InclusionExclusionCode>I</InclusionExclusionCode>
   <IntervalBoundaryTypeCode>1</IntervalBoundaryTypeCode>
   <LowerBoundaryEmployeeID>*</LowerBoundaryEmployeeID>
   <UpperBoundaryEmployeeID></UpperBoundaryEmployeeID>
  </SelectionByEmployeeID>
 </EmployeeDataSelectionByIdentification>
 <PROCESSING_CONDITIONS>
  <QueryHitsMaximumNumberValue>5</QueryHitsMaximumNumberValue>
  <QueryHitsUnlimitedIndicator>false</QueryHitsUnlimitedIndicator>
  <LastReturnedObjectID></LastReturnedObjectID>
 </PROCESSING_CONDITIONS>
</n0:EmployeeDataByIdentificationQuery_sync>
   </soapenv:Body>
</soapenv:Envelope>`;

async function testSAP() {
    try {
        console.log("-> Đang gọi SAP...");
        const res = await axios.post(SAP_URL, soapRequestXml, { 
            auth: SAP_AUTH, 
            headers: { 'Content-Type': 'text/xml; charset=utf-8' }
        });
        const parser = new xml2js.Parser({ explicitArray: false, ignoreAttrs: true, tagNameProcessors: [xml2js.processors.stripPrefix] });
        const result = await parser.parseStringPromise(res.data);
        
        console.log("✅ KẾT QUẢ SAP TRẢ VỀ (JSON):");
        console.log(JSON.stringify(result, null, 2));
    } catch (e) {
        console.error("❌ LỖI GỌI SAP:", e.message);
        if(e.response) console.error("Chi tiết:", e.response.data);
    }
}
testSAP();
