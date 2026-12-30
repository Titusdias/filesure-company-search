import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname } from 'node:path';

const files = new Set(['index.html','app.mjs','search.mjs','styles.css','companies.csv',
  'assets/inter.woff2','assets/mark.svg','assets/city.svg','tests/browser.html']);
const types = {'.html':'text/html','.mjs':'text/javascript','.css':'text/css','.csv':'text/csv',
  '.svg':'image/svg+xml','.woff2':'font/woff2'};

createServer(async (req,res) => {
  const path = new URL(req.url,'http://localhost').pathname.slice(1) || 'index.html';
  if (files.has(path)) {
    const body = await readFile(new URL(path,import.meta.url)).catch(() => null);
    if (body) {
      res.writeHead(200,{'Content-Type':types[extname(path)],'Cache-Control':'no-store'});
      return res.end(body);
    }
  }
  res.writeHead(404).end();
}).listen(Number(process.argv[2] || 4173),'127.0.0.1',function () {
  console.log('http://127.0.0.1:' + this.address().port);
});
