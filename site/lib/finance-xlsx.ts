import { BlobReader, TextWriter, ZipReader } from '@zip.js/zip.js';

const maxXmlBytes = 4 * 1024 * 1024;
const tags = (root: Document | Element, name: string) => Array.from(root.getElementsByTagNameNS('*', name));
const stringValue = (node: Element) => tags(node, 't').map(text => text.textContent).join('');

function excelDate(number: number, date1904: boolean) {
 // Excel's 1900 epoch includes the fictitious 1900-02-29. Current statement dates are after it.
 if (number < 61 || number >= 2957000) return '';
 const epoch = date1904 ? Date.UTC(1904, 0, 1) : Date.UTC(1899, 11, 30);
 const date = new Date(epoch + Math.round(number * 86400) * 1000);
 const text = date.toISOString().slice(0, 19).replace('T', ' ');
 return Number.isInteger(number) ? text.slice(0, 10) : text;
}

export async function financeXlsxRows(file: File) {
 const reader = new ZipReader(new BlobReader(file), { useWebWorkers: false });
 try {
  const entries = await reader.getEntries();
  const sheets = entries.filter(entry => /^xl\/worksheets\/sheet\d+\.xml$/.test(entry.filename));
  if (sheets.length !== 1) throw Error('请选择只有一张交易明细表的 Excel 文件，或将明细另存为 CSV。');
  async function read(path: string) {
   const entry = entries.find(item => item.filename === path);
   if (!entry || entry.directory) return;
   if (entry.encrypted || entry.uncompressedSize > maxXmlBytes) throw Error('Excel 内容过大或已加密。请先解压账单或缩短日期范围。');
   const text = await entry.getData(new TextWriter(), { checkSignature: true });
   if (text.length > maxXmlBytes || /<!DOCTYPE|<!ENTITY/i.test(text)) throw Error('无法读取 Excel 内容。');
   const doc = new DOMParser().parseFromString(text, 'application/xml');
   if (tags(doc, 'parsererror').length) throw Error('无法读取 Excel 内容。');
   return doc;
  }
  const [sheet, strings, book] = await Promise.all([read(sheets[0].filename), read('xl/sharedStrings.xml'), read('xl/workbook.xml')]);
  if (!sheet) throw Error('Excel 没有交易明细。');
  const shared = strings ? tags(strings, 'si').map(stringValue) : [];
  const date1904 = book ? /^(?:true|1)$/.test(tags(book, 'workbookPr')[0]?.getAttribute('date1904') ?? '') : false;
  let dateColumn = -1;
  return tags(sheet, 'row').map((row, index) => {
   const cells: string[] = [];
   let nextColumn = 0;
   for (const cell of tags(row, 'c')) {
    const address = /^([A-Z]{1,3})\d+$/.exec(cell.getAttribute('r') ?? '');
    const col = address ? [...address[1]].reduce((value, char) => value * 26 + char.charCodeAt(0) - 64, 0) - 1 : nextColumn;
    nextColumn = col + 1;
    if (col >= 100) continue;
    const type = cell.getAttribute('t');
    const value = tags(cell, 'v')[0]?.textContent ?? '';
    let text = type === 's' ? shared[Number(value)] ?? '' : type === 'inlineStr' ? stringValue(cell) : value;
    if (col === dateColumn && (!type || type === 'n') && /^\d+(?:\.\d+)?$/.test(text)) text = excelDate(Number(text), date1904);
    while (cells.length < col) cells.push('');
    cells[col] = text;
   }
   const found = cells.findIndex(cell => /^(?:交易时间|date|transaction date)$/i.test(cell.trim()));
   if (dateColumn < 0 && found >= 0 && cells.some(cell => /^(?:交易对方|type|kind)$/i.test(cell.trim()))) dateColumn = found;
   return { row: Number(row.getAttribute('r')) || index + 1, cells };
  });
 } finally {
  await reader.close();
 }
}

