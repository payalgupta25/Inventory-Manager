export class CsvParseError extends Error {
  constructor(message, line = 1) {
    super(message)
    this.line = line
  }
}

export function parseCsv(input, { maxRows = 500 } = {}) {
  if (typeof input !== 'string' || input.trim().length === 0) {
    throw new CsvParseError('The CSV file is empty.')
  }

  const text = input.charCodeAt(0) === 0xfeff ? input.slice(1) : input
  const rows = []
  let row = []
  let field = ''
  let inQuotes = false
  let closedQuote = false
  let line = 1
  let rowLine = 1
  let index = 0

  const pushField = () => {
    row.push(field)
    field = ''
    closedQuote = false
  }
  const pushRow = () => {
    pushField()
    if (row.some((cell) => cell.trim() !== '')) rows.push({ line: rowLine, values: row })
    row = []
    rowLine = line
  }

  while (index < text.length) {
    const char = text[index]
    if (inQuotes) {
      if (char === '"' && text[index + 1] === '"') {
        field += '"'
        index += 2
        continue
      }
      if (char === '"') {
        inQuotes = false
        closedQuote = true
        index += 1
        continue
      }
      if (char === '\r' || char === '\n') {
        if (char === '\r' && text[index + 1] === '\n') index += 1
        field += '\n'
        line += 1
        index += 1
        continue
      }
      field += char
      index += 1
      continue
    }

    if (closedQuote && char !== ',' && char !== '\r' && char !== '\n' && !/[\t ]/.test(char)) {
      throw new CsvParseError('Unexpected character after a quoted field.', line)
    }
    if (char === '"') {
      if (field.length !== 0) throw new CsvParseError('A quote must start at the beginning of a field.', line)
      inQuotes = true
      index += 1
    } else if (char === ',') {
      pushField()
      index += 1
    } else if (char === '\r' || char === '\n') {
      if (char === '\r' && text[index + 1] === '\n') index += 1
      line += 1
      pushRow()
      index += 1
    } else {
      if (!closedQuote) field += char
      index += 1
    }
  }

  if (inQuotes) throw new CsvParseError('A quoted field was not closed.', rowLine)
  if (field.length > 0 || row.length > 0 || closedQuote) pushRow()
  if (!rows.length) throw new CsvParseError('The CSV file has no header row.')
  if (rows.length - 1 > maxRows) throw new CsvParseError(`The CSV can contain at most ${maxRows} data rows.`, rows[maxRows + 1]?.line ?? line)
  return { header: rows[0].values, records: rows.slice(1) }
}

export function normalizeCsvHeader(value) {
  return String(value ?? '').trim().toLowerCase().replace(/[\s_-]+/g, '')
}

export function csvCell(value) {
  let text = String(value ?? '')
  // Prefix spreadsheet formulas with an apostrophe so exported text stays inert.
  if (/^[\s]*[=+@-]/.test(text) || /^[\t\r]/.test(text)) text = `'${text}`
  return `"${text.replaceAll('"', '""')}"`
}

export function toCsv(rows) {
  return rows.map((row) => row.map(csvCell).join(',')).join('\r\n') + '\r\n'
}
