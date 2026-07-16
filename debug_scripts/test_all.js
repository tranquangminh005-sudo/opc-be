const express = require('express');
const axios = require('axios');
const app = express();
app.get('/api/dashboard', (req, res) => {
    res.json({role: req.headers['role']});
});
const server = app.listen(3001, async () => {
    try {
        const res = await axios.get('http://localhost:3001/api/dashboard', {
            headers: { 'role': 'SALES' }
        });
        console.log("Returned role:", res.data.role);
        console.log("Matches SALES?", res.data.role === 'SALES');
    } catch(e) {}
    server.close();
});
