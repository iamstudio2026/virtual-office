import { existsSync, mkdirSync, writeFileSync, readFileSync, unlinkSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const productsDir = join(__dirname, '../../data/products');

export interface SavedProduct {
  id: string;
  title: string;
  content: string;
  format: string;
  filePath: string;
  savedAt: string;
}

function ensureDir(): void {
  if (!existsSync(productsDir)) {
    mkdirSync(productsDir, { recursive: true });
  }
}

export function saveProduct(id: string, title: string, content: string, format: string = 'md'): SavedProduct {
  ensureDir();
  
  const safeName = title
    .toLowerCase()
    .replace(/[^a-zA-Z0-9\s]/g, '')
    .replace(/\s+/g, '_')
    .substring(0, 50);
  
  const timestamp = Date.now();
  const filename = `${safeName}_${id.substring(0, 8)}_${timestamp}.${format}`;
  const filePath = join(productsDir, filename);
  
  writeFileSync(filePath, content, 'utf-8');
  
  return {
    id,
    title,
    content,
    format,
    filePath: filename,
    savedAt: new Date().toISOString(),
  };
}

export function getProductFile(filename: string): { content: string; path: string } | null {
  const filePath = join(productsDir, filename);
  
  if (!existsSync(filePath)) {
    return null;
  }
  
  const content = readFileSync(filePath, 'utf-8');
  return { content, path: filePath };
}

export function deleteProductFile(filename: string): boolean {
  if (!filename) return false;
  
  const filePath = join(productsDir, filename);
  
  if (!existsSync(filePath)) {
    return false;
  }
  
  try {
    unlinkSync(filePath);
    return true;
  } catch {
    return false;
  }
}

export function getProductsDir(): string {
  ensureDir();
  return productsDir;
}
