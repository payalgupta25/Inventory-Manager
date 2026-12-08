import test from 'node:test'
import assert from 'node:assert/strict'
import { CsvParseError, csvCell, normalizeCsvHeader, parseCsv, toCsv } from '../src/utils/csv.js'

test('parses BOM, CRLF, escaped quotes, commas, and multiline fields', () => {
  const result = parseCsv('\uFEFFsku,name,description\r\nA-1,"Tape, wide","first line\r\nsecond line"\r\n')
  assert.deepEqual(result.header, ['sku', 'name', 'description'])
  assert.deepEqual(result.records, [{ line: 2, values: ['A-1', 'Tape, wide', 'first line\nsecond line'] }])
  assert.deepEqual(parseCsv('a,b\n1,"say ""hello"""').records[0].values, ['1', 'say "hello"'])
})

test('ignores empty lines and preserves physical source line numbers', () => {
  assert.deepEqual(parseCsv('sku,name\n\nA-1,Box\n').records, [{ line: 3, values: ['A-1', 'Box'] }])
})

test('rejects malformed quoting and oversized imports', () => {
  assert.throws(() => parseCsv('sku,name\nA-1,"unfinished'), CsvParseError)
  assert.throws(() => parseCsv('sku,name\nA-1,Box', { maxRows: 0 }), /at most 0 data rows/)
  assert.throws(() => parseCsv('sku,name\nA-1,"bad"tail'), /Unexpected character/)
})

test('normalizes readable header variants', () => {
  assert.equal(normalizeCsvHeader(' Reorder Level '), 'reorderlevel')
  assert.equal(normalizeCsvHeader('unit_of-measure'), 'unitofmeasure')
})

test('quotes CSV values and neutralizes spreadsheet formula cells', () => {
  assert.equal(csvCell('a,"b"'), '"a,""b"""')
  assert.equal(csvCell('=1+1'), '"\'=1+1"')
  assert.equal(toCsv([['sku', 'name'], ['A-1', 'Box']]), '"sku","name"\r\n"A-1","Box"\r\n')
})
