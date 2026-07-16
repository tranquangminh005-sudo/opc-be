const express = require('express');
const app = express();
app.get('/api/dashboard', (req, res) => {
    console.log("Headers:", req.headers);
    res.json({role: req.headers['role']});
});
app.listen(3001, () => console.log('started'));
