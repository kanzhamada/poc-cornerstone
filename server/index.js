const express = require('express');
const path = require('path');
const fs = require('fs');

const app = express();
const PORT = 3007;

// Middleware to serve static files from 'public'
app.use(express.static(path.join(__dirname, '../public')));
// Middleware to serve node_modules for ESM imports
app.use('/node_modules', express.static(path.join(__dirname, '../node_modules')));

// Path to DICOM data
const DATA_DIR = path.join(__dirname, '../data');

// Endpoint to list DICOM files
app.get('/api/images', (req, res) => {
    try {
        if (!fs.existsSync(DATA_DIR)) {
            console.error('Data directory not found:', DATA_DIR);
            return res.status(500).json({ error: 'Data directory not configured' });
        }

        const files = fs.readdirSync(DATA_DIR).filter(file => {
            // Basic filter for DICOM files (usually no extension or .dcm)
            // For this POC, we'll accept all files that are not hidden
            return !file.startsWith('.');
        });
        
        console.log(`Found ${files.length} files in ${DATA_DIR}`);
        res.json(files);
    } catch (error) {
        console.error('Error reading data directory:', error);
        res.status(500).json({ error: 'Failed to list images' });
    }
});

// Endpoint to serve a specific DICOM file
app.get('/api/images/:filename', (req, res) => {
    const filename = req.params.filename;
    const filePath = path.join(DATA_DIR, filename);

    if (fs.existsSync(filePath)) {
        // Set appropriate headers for DICOM
        res.setHeader('Content-Type', 'application/dicom');
        fs.createReadStream(filePath).pipe(res);
    } else {
        res.status(404).json({ error: 'File not found' });
    }
});


// Proxy to External API (Port 8000)
// We proxy this to avoid CORS issues from the frontend
app.get('/api/external/reports/instances_paginated/:seriesId', async (req, res) => {
    const { seriesId } = req.params;
    const { page, page_size } = req.query;
    
    // Construct the external URL
    // Ensure we propagate query params
    const targetUrl = `http://localhost:8000/api/v1/reports/instances_paginated/${seriesId}?page=${page || 1}&page_size=${page_size || 10}`;

    console.log(`Proxying request to: ${targetUrl}`);

    try {
        // Native fetch (Node 18+)
        const response = await fetch(targetUrl);
        
        if (!response.ok) {
            console.error(`External API Error: ${response.status} ${response.statusText}`);
            return res.status(response.status).json({ error: 'External API Error' });
        }

        const data = await response.json();
        res.json(data);

    } catch (error) {
        console.error('Proxy Error:', error);
        res.status(500).json({ error: 'Failed to fetch from external API' });
    }
});

// Image Proxy to stream DICOM files from Azure SAS URLs (Avoiding CORS)
app.get('/api/proxy/image', async (req, res) => {
    const { url } = req.query;

    if (!url) {
        return res.status(400).json({ error: 'Missing url parameter' });
    }

    try {
        console.log(`Proxying image: ${url}`);
        const response = await fetch(url);

        if (!response.ok) {
            console.error(`Image Proxy Error: ${response.status} ${response.statusText}`);
            return res.status(response.status).send(`Failed to fetch image: ${response.statusText}`);
        }

        // Forward important headers
        const contentType = response.headers.get('content-type');
        if (contentType) {
            res.setHeader('Content-Type', contentType);
        }
        
        // Stream the body to the client
        // Node 18+ fetch returns a web stream, but Express needs a Node stream.
        // We can convert or use arrayBuffer. For simplicity with native fetch in older Node or mixed envs:
        const arrayBuffer = await response.arrayBuffer();
        const buffer = Buffer.from(arrayBuffer);
        res.send(buffer);

        // Ideally we would pipe the stream, but native fetch.body is a Web ReadableStream, 
        // and converting to Node Readable for res.pipe requires 'stream/web' or utilities.
        // Buffer loading is safe for single slice DICOMs (usually < 1MB).

    } catch (error) {
        console.error('Image Proxy Exception:', error);
        res.status(500).json({ error: 'Failed to proxy image' });
    }
});


app.listen(PORT, () => {
    console.log(`DICOM Viewer POC running at http://localhost:${PORT}`);
    console.log(`Serving DICOM files from: ${DATA_DIR}`);
});
