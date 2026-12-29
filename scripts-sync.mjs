import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
const cwd = path.dirname(fileURLToPath(import.meta.url));
const port = process.env.PORT || '4173';
const origin = `http://127.0.0.1:${port}`;
let helper;
try {
  try { await fetch(`${origin}/api/state`); }
  catch {
    helper = spawn(process.execPath, [path.join(cwd, 'server.mjs')], { cwd, stdio: 'ignore', windowsHide: true });
    await new Promise(resolve => setTimeout(resolve, 800));
  }
  const initial = await fetch(`${origin}/api/state`);
  const state = await initial.json();
  if (!initial.ok) throw new Error(state.error);
  console.log('Đang đồng bộ dữ liệu lên GitHub…');
  const response = await fetch(`${origin}/api/sync`, { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: origin }, body: JSON.stringify({ revision: state.revision }) });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error);
  console.log(result.message);
} catch (error) { console.error(error.message); process.exitCode = 1; }
finally { if (helper) helper.kill(); }
