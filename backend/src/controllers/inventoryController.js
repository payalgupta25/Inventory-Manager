import { Prisma } from '@prisma/client'
import { prisma } from '../config/prisma.js'
import { CsvParseError, normalizeCsvHeader, parseCsv, toCsv } from '../utils/csv.js'

const MAX_PAGE_SIZE = 100
const MAX_IMPORT_ROWS = 500

class InventoryRuleError extends Error {
  constructor(status, message) {
    super(message)
    this.status = status
  }
}

function objectBody(body) {
  return body && typeof body === 'object' && !Array.isArray(body) ? body : null
}

function cleanText(value, maximum, { required = false } = {}) {
  if (typeof value !== 'string') return required ? null : undefined
  const cleaned = value.trim()
  if ((required && cleaned.length === 0) || cleaned.length > maximum) return null
  return cleaned
}

function decimalValue(value, { allowZero = false } = {}) {
  if (typeof value !== 'string' && typeof value !== 'number') return null
  const raw = String(value).trim()
  if (!/^\d{1,9}(?:\.\d{1,3})?$/.test(raw)) return null

  try {
    const decimal = new Prisma.Decimal(raw)
    if (!allowZero && decimal.lte(0)) return null
    return decimal
  } catch {
    return null
  }
}

function sendValidationError(response, message) {
  return response.status(400).json({ error: message })
}

function parseImportFile(request, response, requiredHeaders, optionalHeaders = []) {
  if (typeof request.body !== 'string') {
    return { response: sendValidationError(response, 'Upload the CSV file as text/csv.') }
  }
  let parsed
  try {
    parsed = parseCsv(request.body, { maxRows: MAX_IMPORT_ROWS })
  } catch (error) {
    if (error instanceof CsvParseError) {
      return { response: sendValidationError(response, `CSV line ${error.line}: ${error.message}`) }
    }
    throw error
  }

  const headers = parsed.header.map(normalizeCsvHeader)
  if (headers.some((header) => !header)) return { response: sendValidationError(response, 'Every CSV column needs a header.') }
  if (new Set(headers).size !== headers.length) return { response: sendValidationError(response, 'The CSV has duplicate column headers.') }
  const missing = requiredHeaders.filter((header) => !headers.includes(header))
  if (missing.length) return { response: sendValidationError(response, `Missing required column${missing.length === 1 ? '' : 's'}: ${missing.join(', ')}.`) }
  const allowed = new Set([...requiredHeaders, ...optionalHeaders])
  const unknown = headers.filter((header) => !allowed.has(header))
  if (unknown.length) return { response: sendValidationError(response, `Unknown CSV column${unknown.length === 1 ? '' : 's'}: ${unknown.join(', ')}.`) }
  if (!parsed.records.length) return { response: sendValidationError(response, 'Add at least one data row below the header.') }
  return { headers, records: parsed.records }
}

function recordValues(headers, record) {
  const values = Object.fromEntries(headers.map((header, index) => [header, record.values[index] ?? '']))
  return values
}

function importKeyFor(request, line) {
  const batchId = request.get('Idempotency-Key')
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(batchId ?? '')) return null
  return `${batchId}:${line}`
}

function csvBatchId(request) {
  return request.get('Idempotency-Key')
}

function summarizeImport(results) {
  return {
    total: results.length,
    imported: results.filter((result) => result.status === 'imported').length,
    skipped: results.filter((result) => result.status === 'skipped').length,
    failed: results.filter((result) => result.status === 'failed').length,
  }
}

function handlePrismaError(error, response) {
  if (error.code === 'P2002') {
    return response.status(409).json({ error: 'That SKU or name is already in use.' })
  }
  if (error.code === 'P2003') {
    return response.status(400).json({ error: 'One of the referenced records does not exist.' })
  }
  const diagnostic = String(error.message ?? 'No diagnostic message provided.')
    .replace(/(?:postgres(?:ql)?|prisma):\/\/[^\s"'`]+/gi, '[database URL redacted]')
    .slice(0, 800)
  console.error('Inventory request failed:', error.name, error.code ?? 'NO_CODE', diagnostic)

  if (error.code === 'P2028') {
    return response.status(503).json({ error: 'The stock transaction expired before it finished. Check the item history, then try again.' })
  }

  if (
    error.code === 'P2024'
    || /timed out fetching a new connection|max clients reached|too many connections|connection pool.*timeout/i.test(diagnostic)
  ) {
    return response.status(503).json({ error: 'The stockroom database is busy right now. Wait a few seconds, then try again.' })
  }

  return response.status(500).json({ error: 'The inventory request could not be completed.' })
}

export async function listCategories(_request, response) {
  const categories = await prisma.category.findMany({
    orderBy: { name: 'asc' },
    select: { id: true, name: true },
  })
  return response.json({ categories })
}

export async function createCategory(request, response) {
  const body = objectBody(request.body)
  const name = cleanText(body?.name, 60, { required: true })
  if (!name) return sendValidationError(response, 'Category name is required (up to 60 characters).')

  try {
    const category = await prisma.category.create({ data: { name }, select: { id: true, name: true } })
    return response.status(201).json({ category })
  } catch (error) {
    return handlePrismaError(error, response)
  }
}

export async function listLocations(request, response) {
  const where = {
    ...(request.user.role === 'MANAGER' ? {} : { assignments: { some: { userId: request.user.id } } }),
  }
  const search = typeof request.query.search === 'string' ? request.query.search.trim().slice(0, 100) : ''
  if (search) where.name = { contains: search, mode: 'insensitive' }
  const paginated = request.query.page !== undefined || request.query.pageSize !== undefined || search.length > 0
  if (!paginated) {
    const locations = await prisma.location.findMany({ where, orderBy: { name: 'asc' }, select: { id: true, name: true } })
    return response.json({ locations })
  }
  const page = Number(request.query.page ?? 1)
  const pageSize = Number(request.query.pageSize ?? 20)
  if (!Number.isInteger(page) || page < 1 || !Number.isInteger(pageSize) || pageSize < 1 || pageSize > MAX_PAGE_SIZE) {
    return sendValidationError(response, 'Use a positive page and a pageSize between 1 and 100.')
  }
  const [total, locations] = await prisma.$transaction([
    prisma.location.count({ where }),
    prisma.location.findMany({
      where,
      orderBy: { name: 'asc' },
      skip: (page - 1) * pageSize,
      take: pageSize,
      select: { id: true, name: true },
    }),
  ])
  return response.json({ locations, page, pageSize, total })
}

export async function createLocation(request, response) {
  const body = objectBody(request.body)
  const name = cleanText(body?.name, 100, { required: true })
  if (!name) return sendValidationError(response, 'Location name is required (up to 100 characters).')

  try {
    const location = await prisma.location.create({ data: { name }, select: { id: true, name: true } })
    return response.status(201).json({ location })
  } catch (error) {
    return handlePrismaError(error, response)
  }
}

export async function listStaff(_request, response) {
  const users = await prisma.user.findMany({
    where: { role: 'STAFF' },
    orderBy: { name: 'asc' },
    select: {
      id: true,
      name: true,
      email: true,
      createdAt: true,
      locationAssignments: { select: { location: { select: { id: true, name: true } } } },
    },
  })
  const staff = users.map(({ locationAssignments, ...user }) => ({ ...user, assignments: locationAssignments }))
  return response.json({ staff })
}

export async function replaceStaffLocations(request, response) {
  const body = objectBody(request.body)
  if (!Array.isArray(body?.locationIds) || body.locationIds.some((id) => typeof id !== 'string')) {
    return sendValidationError(response, 'locationIds must be an array of location IDs.')
  }

  const locationIds = [...new Set(body.locationIds)]
  if (locationIds.length > 100) return sendValidationError(response, 'A staff member can be assigned to at most 100 locations.')

  try {
    const result = await prisma.$transaction(async (tx) => {
      const staff = await tx.user.findUnique({ where: { id: request.params.userId }, select: { id: true, role: true } })
      if (!staff) return { status: 404, error: 'Staff account not found.' }
      if (staff.role !== 'STAFF') return { status: 400, error: 'Locations can only be assigned to staff accounts.' }

      const foundLocations = await tx.location.count({ where: { id: { in: locationIds } } })
      if (foundLocations !== locationIds.length) return { status: 400, error: 'One or more locations do not exist.' }

      await tx.staffLocation.deleteMany({ where: { userId: staff.id } })
      if (locationIds.length > 0) {
        await tx.staffLocation.createMany({ data: locationIds.map((locationId) => ({ userId: staff.id, locationId })) })
      }

      return { status: 200, locations: await tx.location.findMany({
        where: { id: { in: locationIds } },
        orderBy: { name: 'asc' },
        select: { id: true, name: true },
      }) }
    })

    if (result.error) return response.status(result.status).json({ error: result.error })
    return response.json({ locations: result.locations })
  } catch (error) {
    return handlePrismaError(error, response)
  }
}

function parseListOptions(query) {
  const page = Number(query.page ?? 1)
  const pageSize = Number(query.pageSize ?? 20)
  if (!Number.isInteger(page) || page < 1 || !Number.isInteger(pageSize) || pageSize < 1 || pageSize > MAX_PAGE_SIZE) {
    return null
  }

  const allowedSorts = ['name', 'sku', 'reorderLevel', 'createdAt']
  const sortBy = allowedSorts.includes(query.sortBy) ? query.sortBy : 'name'
  const sortOrder = query.sortOrder === 'desc' ? 'desc' : 'asc'
  return { page, pageSize, sortBy, sortOrder }
}

export async function listItems(request, response) {
  const options = parseListOptions(request.query)
  if (!options) return sendValidationError(response, 'Use a positive page and a pageSize between 1 and 100.')

  const where = {}
  const search = typeof request.query.search === 'string' ? request.query.search.trim().slice(0, 120) : ''
  if (search) {
    where.OR = [
      { name: { contains: search, mode: 'insensitive' } },
      { sku: { contains: search, mode: 'insensitive' } },
    ]
  }
  if (typeof request.query.categoryId === 'string' && request.query.categoryId) {
    where.categoryId = request.query.categoryId
  }
  if (request.user.role === 'MANAGER' && request.query.archived === 'true') where.archivedAt = { not: null }
  else where.archivedAt = null

  const [total, items] = await prisma.$transaction([
    prisma.item.count({ where }),
    prisma.item.findMany({
      where,
      orderBy: { [options.sortBy]: options.sortOrder },
      skip: (options.page - 1) * options.pageSize,
      take: options.pageSize,
      include: { category: { select: { id: true, name: true } } },
    }),
  ])
  const movementTotals = items.length
    ? await prisma.$queryRaw`
      SELECT "itemId", COALESCE(SUM(
        CASE
          WHEN "kind" = 'RECEIPT'::"MovementKind" THEN "quantity"
          WHEN "kind" = 'ISSUE'::"MovementKind" THEN -"quantity"
          WHEN "kind" = 'ADJUSTMENT'::"MovementKind"
            AND "adjustmentDirection" = 'INCREASE'::"AdjustmentDirection" THEN "quantity"
          WHEN "kind" = 'ADJUSTMENT'::"MovementKind"
            AND "adjustmentDirection" = 'DECREASE'::"AdjustmentDirection" THEN -"quantity"
          ELSE 0
        END
      ), 0)::text AS "onHand"
      FROM "StockMovement"
      WHERE "itemId" IN (${Prisma.join(items.map((item) => item.id))})
      GROUP BY "itemId"
    `
    : []
  const totalsByItemId = new Map(movementTotals.map((row) => [row.itemId, row.onHand]))
  const itemsWithStock = items.map((item) => ({ ...item, onHand: totalsByItemId.get(item.id) ?? '0' }))
  return response.json({ items: itemsWithStock, page: options.page, pageSize: options.pageSize, total })
}

export async function getItemDetails(request, response) {
  const item = await prisma.item.findUnique({
    where: { id: request.params.itemId },
    include: { category: { select: { id: true, name: true } } },
  })
  if (!item) return response.status(404).json({ error: 'Item not found.' })
  return response.json({ item })
}

function validateItemInput(body, { partial = false } = {}) {
  if (!body) return { error: 'Request body must be a JSON object.' }
  const data = {}
  const fields = [
    ['sku', 64],
    ['name', 120],
    ['description', 4000],
    ['unitOfMeasure', 24],
    ['categoryId', 100],
  ]

  for (const [field, maximum] of fields) {
    if (partial && !(field in body)) continue
    if (!partial && field === 'description' && !(field in body)) continue
    if (field === 'description' && body[field] === null) {
      data.description = null
      continue
    }
    const value = cleanText(body[field], maximum, { required: field !== 'description' })
    if (value === null || value === undefined) return { error: `${field} is invalid.` }
    data[field] = field === 'sku' ? value.toUpperCase() : value
  }

  if (!partial || 'reorderLevel' in body) {
    const reorderLevel = decimalValue(body.reorderLevel, { allowZero: true })
    if (!reorderLevel) return { error: 'reorderLevel must be a non-negative number with at most 3 decimal places.' }
    data.reorderLevel = reorderLevel
  }

  return { data }
}

function historyValue(field, value) {
  if (value === null || value === undefined) return null
  if (field === 'reorderLevel') return value.toString()
  return String(value)
}

export async function createItem(request, response) {
  const validation = validateItemInput(objectBody(request.body))
  if (validation.error) return sendValidationError(response, validation.error)

  try {
    const item = await prisma.$transaction(async (tx) => {
      const created = await tx.item.create({
        data: validation.data,
        include: { category: { select: { id: true, name: true } } },
      })
      await tx.itemHistory.create({
        data: { itemId: created.id, actorId: request.user.id, kind: 'CREATED' },
      })
      return created
    })
    return response.status(201).json({ item })
  } catch (error) {
    return handlePrismaError(error, response)
  }
}

export async function importItemsCsv(request, response) {
  const parsed = parseImportFile(request, response, ['sku', 'name', 'category', 'unitofmeasure', 'reorderlevel'], ['description'])
  if (parsed.response) return parsed.response
  const categories = await prisma.category.findMany({ select: { id: true, name: true } })
  const categoriesByName = new Map()
  for (const category of categories) {
    const key = category.name.trim().toLowerCase()
    categoriesByName.set(key, [...(categoriesByName.get(key) ?? []), category])
  }

  const results = []
  const createdCategories = new Map()
  for (const record of parsed.records) {
    const values = recordValues(parsed.headers, record)
    if (record.values.length > parsed.headers.length) {
      results.push({ row: record.line, status: 'failed', message: 'This row has more values than the header contains.', values: record.values })
      continue
    }
    const sku = cleanText(values.sku, 64, { required: true })?.toUpperCase()
    const categoryName = cleanText(values.category, 60, { required: true })
    const categoryMatches = categoryName ? categoriesByName.get(categoryName.toLowerCase()) ?? [] : []
    if (!sku) {
      results.push({ row: record.line, status: 'failed', message: 'SKU is required and must be at most 64 characters.', values: record.values })
      continue
    }
    if (!categoryName) {
      results.push({ row: record.line, status: 'failed', message: 'Category is required.', values: record.values })
      continue
    }
    if (categoryMatches.length > 1) {
      results.push({ row: record.line, status: 'failed', message: `Category “${categoryName}” is ambiguous; category names differ only by letter case.`, values: record.values })
      continue
    }

    const validation = validateItemInput({
      sku,
      name: values.name,
      description: values.description?.trim() || null,
      unitOfMeasure: values.unitofmeasure,
      reorderLevel: values.reorderlevel,
      categoryId: categoryMatches[0]?.id ?? 'pending-category',
    })
    if (validation.error) {
      results.push({ row: record.line, status: 'failed', message: validation.error, values: record.values })
      continue
    }
    try {
      let savedCategory
      let categoryWasCreated = false
      for (let attempt = 0; attempt < 2; attempt += 1) {
        try {
          const outcome = await prisma.$transaction(async (tx) => {
            let category = categoryMatches[0]
            if (!category) {
              const matches = await tx.category.findMany({
                where: { name: { equals: categoryName, mode: 'insensitive' } },
                select: { id: true, name: true },
              })
              if (matches.length > 1) throw new InventoryRuleError(409, `Category “${categoryName}” is ambiguous; names differ only by letter case.`)
              category = matches[0]
            }
            const created = !category
            if (!category) category = await tx.category.create({ data: { name: categoryName }, select: { id: true, name: true } })
            const item = await tx.item.create({ data: { ...validation.data, categoryId: category.id } })
            await tx.itemHistory.create({ data: { itemId: item.id, actorId: request.user.id, kind: 'CREATED' } })
            return { category, categoryWasCreated: created }
          })
          savedCategory = outcome.category
          categoryWasCreated = outcome.categoryWasCreated
          break
        } catch (error) {
          if (error.code !== 'P2002' || attempt > 0) throw error
          const existingSku = await prisma.item.findUnique({ where: { sku }, select: { id: true } })
          if (existingSku) throw error
          const matches = await prisma.category.findMany({ where: { name: { equals: categoryName, mode: 'insensitive' } }, select: { id: true, name: true } })
          if (matches.length !== 1) throw error
          categoriesByName.set(categoryName.toLowerCase(), matches)
        }
      }
      const categoryKey = savedCategory.name.toLowerCase()
      categoriesByName.set(categoryKey, [savedCategory])
      if (categoryWasCreated) createdCategories.set(categoryKey, savedCategory.name)
      results.push({ row: record.line, status: 'imported', message: 'Item created.', values: record.values })
    } catch (error) {
      if (error.code === 'P2002') {
        results.push({ row: record.line, status: 'failed', message: `SKU “${sku}” already exists; item imports never overwrite existing items.`, values: record.values })
      } else if (error instanceof InventoryRuleError) {
        results.push({ row: record.line, status: 'failed', message: error.message, values: record.values })
      } else if (error.code === 'P2003') {
        results.push({ row: record.line, status: 'failed', message: 'The category changed during import. Refresh and retry this row.', values: record.values })
      } else {
        console.error('CSV item import row failed:', error.name, error.code ?? 'NO_CODE')
        results.push({ row: record.line, status: 'failed', message: 'The server could not save this row. You can retry the failed rows.', values: record.values })
      }
    }
  }

  return response.json({ headers: parsed.header, summary: summarizeImport(results), categoriesCreated: [...createdCategories.values()], results })
}

export async function updateItem(request, response) {
  const validation = validateItemInput(objectBody(request.body), { partial: true })
  if (validation.error) return sendValidationError(response, validation.error)
  if (Object.keys(validation.data).length === 0) return sendValidationError(response, 'Provide at least one item field to update.')

  try {
    const item = await prisma.$transaction(async (tx) => {
      const existing = await tx.item.findUnique({
        where: { id: request.params.itemId },
        include: { category: { select: { name: true } } },
      })
      if (!existing) return null

      const history = []
      for (const [field, newValue] of Object.entries(validation.data)) {
        let oldValue = existing[field]
        let nextValue = newValue
        if (field === 'categoryId') {
          const nextCategory = await tx.category.findUnique({ where: { id: newValue }, select: { name: true } })
          if (!nextCategory) throw Object.assign(new Error('Category not found.'), { statusCode: 400 })
          oldValue = existing.category.name
          nextValue = nextCategory.name
        }
        if (historyValue(field, oldValue) !== historyValue(field, nextValue)) {
          history.push({
            actorId: request.user.id,
            kind: 'FIELD_CHANGE',
            fieldName: field,
            oldValue: historyValue(field, oldValue),
            newValue: historyValue(field, nextValue),
          })
        }
      }

      const updated = await tx.item.update({
        where: { id: existing.id },
        data: validation.data,
        include: { category: { select: { id: true, name: true } } },
      })
      if (history.length > 0) {
        await tx.itemHistory.createMany({ data: history.map((event) => ({ ...event, itemId: existing.id })) })
      }
      return updated
    })

    if (!item) return response.status(404).json({ error: 'Item not found.' })
    return response.json({ item })
  } catch (error) {
    if (error.statusCode) return response.status(error.statusCode).json({ error: error.message })
    return handlePrismaError(error, response)
  }
}

export async function setItemArchived(request, response) {
  const archived = request.params.action === 'archive'
  const item = await prisma.$transaction(async (tx) => {
    const existing = await tx.item.findUnique({ where: { id: request.params.itemId }, select: { id: true, archivedAt: true } })
    if (!existing) return null

    const archivedAt = archived ? new Date() : null
    if (Boolean(existing.archivedAt) === archived) return { id: existing.id, archivedAt: existing.archivedAt }

    const updated = await tx.item.update({ where: { id: existing.id }, data: { archivedAt }, select: { id: true, archivedAt: true } })
    await tx.itemHistory.create({
      data: {
        itemId: existing.id,
        actorId: request.user.id,
        kind: 'FIELD_CHANGE',
        fieldName: 'archivedAt',
        oldValue: existing.archivedAt?.toISOString() ?? null,
        newValue: archivedAt?.toISOString() ?? null,
      },
    })
    return updated
  })

  if (!item) return response.status(404).json({ error: 'Item not found.' })
  return response.json({ item })
}

async function getLocationBalance(tx, itemId, locationId) {
  const [row] = await tx.$queryRaw`
    SELECT COALESCE(SUM(
      CASE
        WHEN "kind" = 'RECEIPT'::"MovementKind" THEN "quantity"
        WHEN "kind" = 'ISSUE'::"MovementKind" THEN -"quantity"
        WHEN "kind" = 'ADJUSTMENT'::"MovementKind"
          AND "adjustmentDirection" = 'INCREASE'::"AdjustmentDirection" THEN "quantity"
        WHEN "kind" = 'ADJUSTMENT'::"MovementKind"
          AND "adjustmentDirection" = 'DECREASE'::"AdjustmentDirection" THEN -"quantity"
        WHEN "kind" = 'TRANSFER'::"MovementKind" AND "destinationLocationId" = ${locationId} THEN "quantity"
        WHEN "kind" = 'TRANSFER'::"MovementKind" AND "sourceLocationId" = ${locationId} THEN -"quantity"
        ELSE 0
      END
    ), 0)::text AS "balance"
    FROM "StockMovement"
    WHERE "itemId" = ${itemId}
      AND ("locationId" = ${locationId} OR "sourceLocationId" = ${locationId} OR "destinationLocationId" = ${locationId})
  `
  return new Prisma.Decimal(row.balance)
}

async function getLocationBalances(tx, itemId, locationIds) {
  const affectedLocations = Prisma.join(locationIds.map((locationId) => Prisma.sql`(${locationId})`))
  const rows = await tx.$queryRaw`
    WITH affected("locationId") AS (VALUES ${affectedLocations})
    SELECT affected."locationId",
      COALESCE(SUM(CASE
        WHEN movement."kind" = 'RECEIPT'::"MovementKind" AND movement."locationId" = affected."locationId" THEN movement."quantity"
        WHEN movement."kind" = 'ISSUE'::"MovementKind" AND movement."locationId" = affected."locationId" THEN -movement."quantity"
        WHEN movement."kind" = 'ADJUSTMENT'::"MovementKind" AND movement."locationId" = affected."locationId"
          AND movement."adjustmentDirection" = 'INCREASE'::"AdjustmentDirection" THEN movement."quantity"
        WHEN movement."kind" = 'ADJUSTMENT'::"MovementKind" AND movement."locationId" = affected."locationId"
          AND movement."adjustmentDirection" = 'DECREASE'::"AdjustmentDirection" THEN -movement."quantity"
        WHEN movement."kind" = 'TRANSFER'::"MovementKind" AND movement."destinationLocationId" = affected."locationId" THEN movement."quantity"
        WHEN movement."kind" = 'TRANSFER'::"MovementKind" AND movement."sourceLocationId" = affected."locationId" THEN -movement."quantity"
        ELSE 0
      END), 0)::text AS "balance"
    FROM affected
    LEFT JOIN "StockMovement" AS movement
      ON movement."itemId" = ${itemId}
      AND (movement."locationId" = affected."locationId"
        OR movement."sourceLocationId" = affected."locationId"
        OR movement."destinationLocationId" = affected."locationId")
    GROUP BY affected."locationId"
  `
  return new Map(rows.map((row) => [row.locationId, new Prisma.Decimal(row.balance)]))
}

function parseMovement(body, role) {
  if (!body) return { error: 'Request body must be a JSON object.' }
  const kind = typeof body.kind === 'string' ? body.kind.toUpperCase() : ''
  if (!['RECEIPT', 'ISSUE', 'TRANSFER', 'ADJUSTMENT'].includes(kind)) {
    return { error: 'kind must be receipt, issue, transfer, or adjustment.' }
  }
  if (kind === 'ADJUSTMENT' && role !== 'MANAGER') {
    return { error: 'Only managers can record stock adjustments.' , status: 403 }
  }

  const itemId = cleanText(body.itemId, 100, { required: true })
  const quantity = decimalValue(body.quantity)
  if (!itemId || !quantity) return { error: 'Provide a valid itemId and a positive quantity (up to 3 decimal places).' }

  const movement = { itemId, kind, quantity }
  if (kind === 'TRANSFER') {
    movement.sourceLocationId = cleanText(body.sourceLocationId, 100, { required: true })
    movement.destinationLocationId = cleanText(body.destinationLocationId, 100, { required: true })
    if (!movement.sourceLocationId || !movement.destinationLocationId) {
      return { error: 'A transfer needs both sourceLocationId and destinationLocationId.' }
    }
    if (movement.sourceLocationId === movement.destinationLocationId) {
      return { error: 'Source and destination locations must be different.' }
    }
  } else {
    movement.locationId = cleanText(body.locationId, 100, { required: true })
    if (!movement.locationId) return { error: 'A locationId is required for this movement.' }
  }

  if (kind === 'ADJUSTMENT') {
    movement.adjustmentDirection = typeof body.adjustmentDirection === 'string'
      ? body.adjustmentDirection.toUpperCase()
      : ''
    movement.reason = cleanText(body.reason, 500, { required: true })
    if (!['INCREASE', 'DECREASE'].includes(movement.adjustmentDirection) || !movement.reason) {
      return { error: 'An adjustment needs an increase/decrease direction and a reason (up to 500 characters).' }
    }
  }

  return { movement }
}

async function writeMovement(user, movement, importKey = null, expectedUnitOfMeasure = null) {
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    try {
      return await prisma.$transaction(async (tx) => {
        const item = await tx.item.findUnique({ where: { id: movement.itemId }, select: { id: true, archivedAt: true, reorderLevel: true, unitOfMeasure: true } })
        if (!item) throw new InventoryRuleError(404, 'Item not found.')
        if (item.archivedAt) throw new InventoryRuleError(409, 'Archived items cannot receive new stock movements.')
        if (expectedUnitOfMeasure && item.unitOfMeasure.toLowerCase() !== expectedUnitOfMeasure.toLowerCase()) {
          throw new InventoryRuleError(409, 'The item unit changed during import. Refresh the template and retry this row.')
        }

        const locations = movement.kind === 'TRANSFER'
          ? [movement.sourceLocationId, movement.destinationLocationId]
          : [movement.locationId]
        const locationRecords = await tx.location.findMany({ where: { id: { in: locations } }, select: { id: true } })
        if (locationRecords.length !== locations.length) throw new InventoryRuleError(404, 'Location not found.')
        if (user.role === 'STAFF') {
          const assignments = await tx.staffLocation.findMany({
            where: { userId: user.id, locationId: { in: locations } },
            select: { locationId: true },
          })
          if (assignments.length !== locations.length) {
            throw new InventoryRuleError(403, 'You can only record stock at locations assigned to you.')
          }
        }

        const sourceLocationId = movement.kind === 'TRANSFER'
          ? movement.sourceLocationId
          : movement.locationId
        const decreasesStock = movement.kind === 'ISSUE'
          || movement.kind === 'TRANSFER'
          || (movement.kind === 'ADJUSTMENT' && movement.adjustmentDirection === 'DECREASE')

        const balancesBefore = await getLocationBalances(tx, item.id, locations)
        if (decreasesStock) {
          const available = balancesBefore.get(sourceLocationId) ?? new Prisma.Decimal(0)
          if (available.lt(movement.quantity)) {
            throw new InventoryRuleError(409, `Not enough stock at the source location. Available: ${available.toString()}.`)
          }
        }

        const deltas = new Map(locations.map((locationId) => [locationId, new Prisma.Decimal(0)]))
        if (movement.kind === 'RECEIPT') deltas.set(movement.locationId, movement.quantity)
        else if (movement.kind === 'ISSUE') deltas.set(movement.locationId, movement.quantity.negated())
        else if (movement.kind === 'TRANSFER') {
          deltas.set(movement.sourceLocationId, movement.quantity.negated())
          deltas.set(movement.destinationLocationId, movement.quantity)
        } else {
          deltas.set(movement.locationId, movement.adjustmentDirection === 'INCREASE' ? movement.quantity : movement.quantity.negated())
        }

        const increasedLocationIds = locations.filter((locationId) => deltas.get(locationId).gt(0))
        const thresholds = increasedLocationIds.length
          ? await tx.itemLocationThreshold.findMany({
              where: { itemId: item.id, locationId: { in: increasedLocationIds } },
              select: { locationId: true, reorderLevel: true },
            })
          : []
        const thresholdByLocation = new Map(thresholds.map(({ locationId, reorderLevel }) => [locationId, reorderLevel]))

        const created = await tx.stockMovement.create({
          data: { ...movement, ...(importKey ? { importKey } : {}), recordedById: user.id },
          include: {
            recordedBy: { select: { id: true, name: true } },
            location: { select: { id: true, name: true } },
            sourceLocation: { select: { id: true, name: true } },
            destinationLocation: { select: { id: true, name: true } },
          },
        })

        const balances = {}
        const recoveredLocationIds = []
        for (const locationId of locations) {
          const balance = (balancesBefore.get(locationId) ?? new Prisma.Decimal(0)).plus(deltas.get(locationId))
          balances[locationId] = balance.toString()
          const threshold = thresholdByLocation.get(locationId) ?? item.reorderLevel
          if (deltas.get(locationId).gt(0) && balance.gte(threshold)) recoveredLocationIds.push(locationId)
        }
        if (recoveredLocationIds.length) {
          await tx.lowStockAlertState.updateMany({
            where: { itemId: item.id, locationId: { in: recoveredLocationIds }, dismissedAt: { not: null } },
            data: { dismissedAt: null, dismissedById: null },
          })
        }
        return { movement: created, balances }
      }, {
        isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
        maxWait: 10_000,
        timeout: 15_000,
      })
    } catch (error) {
      if (error instanceof InventoryRuleError) throw error
      if (error.code === 'P2034' && attempt < 3) continue
      if (error.code === 'P2034') {
        throw new InventoryRuleError(409, 'Stock changed at the same time. Please retry the movement.')
      }
      throw error
    }
  }
}

export async function createMovement(request, response) {
  const parsed = parseMovement(objectBody(request.body), request.user.role)
  if (parsed.error) return response.status(parsed.status ?? 400).json({ error: parsed.error })

  try {
    const result = await writeMovement(request.user, parsed.movement)
    return response.status(201).json(result)
  } catch (error) {
    if (error instanceof InventoryRuleError) return response.status(error.status).json({ error: error.message })
    return handlePrismaError(error, response)
  }
}

export async function importReceiptsCsv(request, response) {
  const parsed = parseImportFile(request, response, ['sku', 'location', 'quantity', 'unitofmeasure'])
  if (parsed.response) return parsed.response
  const batchHeader = csvBatchId(request)
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(batchHeader ?? '')) {
    return sendValidationError(response, 'Send a UUID in the Idempotency-Key header. Reuse the same key only when retrying this exact file.')
  }

  const [items, locations, assignments] = await Promise.all([
    prisma.item.findMany({ select: { id: true, sku: true, archivedAt: true, unitOfMeasure: true } }),
    prisma.location.findMany({ select: { id: true, name: true } }),
    request.user.role === 'STAFF'
      ? prisma.staffLocation.findMany({ where: { userId: request.user.id }, select: { locationId: true } })
      : Promise.resolve([]),
  ])
  const itemBySku = new Map(items.map((item) => [item.sku.toUpperCase(), item]))
  const locationsByName = new Map()
  for (const location of locations) {
    const key = location.name.trim().toLowerCase()
    locationsByName.set(key, [...(locationsByName.get(key) ?? []), location])
  }
  const allowedLocationIds = new Set(assignments.map(({ locationId }) => locationId))
  const results = []

  for (const record of parsed.records) {
    const values = recordValues(parsed.headers, record)
    if (record.values.length > parsed.headers.length) {
      results.push({ row: record.line, status: 'failed', message: 'This row has more values than the header contains.', values: record.values })
      continue
    }
    const sku = cleanText(values.sku, 64, { required: true })?.toUpperCase()
    const locationName = cleanText(values.location, 100, { required: true })
    const quantity = decimalValue(values.quantity)
    if (!sku) {
      results.push({ row: record.line, status: 'failed', message: 'SKU is required and must be at most 64 characters.', values: record.values })
      continue
    }
    if (!locationName) {
      results.push({ row: record.line, status: 'failed', message: 'Location is required.', values: record.values })
      continue
    }
    if (!quantity) {
      results.push({ row: record.line, status: 'failed', message: 'Quantity must be positive and have at most 3 decimal places.', values: record.values })
      continue
    }
    const item = itemBySku.get(sku)
    if (!item) {
      results.push({ row: record.line, status: 'failed', message: `SKU “${sku}” was not found.`, values: record.values })
      continue
    }
    const suppliedUnit = cleanText(values.unitofmeasure, 24, { required: true })
    if (!suppliedUnit) {
      results.push({ row: record.line, status: 'failed', message: 'Unit of measure is required and must be at most 24 characters.', values: record.values })
      continue
    }
    if (suppliedUnit.toLowerCase() !== item.unitOfMeasure.toLowerCase()) {
      results.push({ row: record.line, status: 'failed', message: `Unit mismatch: SKU “${sku}” uses “${item.unitOfMeasure}”.`, values: record.values })
      continue
    }
    const locationMatches = locationsByName.get(locationName.toLowerCase()) ?? []
    if (!locationMatches.length) {
      results.push({ row: record.line, status: 'failed', message: `Location “${locationName}” was not found.`, values: record.values })
      continue
    }
    if (locationMatches.length > 1) {
      results.push({ row: record.line, status: 'failed', message: `Location “${locationName}” is ambiguous; names differ only by letter case.`, values: record.values })
      continue
    }
    const location = locationMatches[0]
    const importKey = importKeyFor(request, record.line)
    const existingImport = await prisma.stockMovement.findUnique({
      where: { importKey },
      select: { itemId: true, kind: true, locationId: true, quantity: true },
    })
    if (existingImport) {
      if (existingImport.itemId === item.id && existingImport.kind === 'RECEIPT' && existingImport.locationId === location.id && existingImport.quantity.equals(quantity)) {
        results.push({ row: record.line, status: 'skipped', message: 'This receipt was already recorded by an earlier attempt.', values: record.values })
      } else {
        results.push({ row: record.line, status: 'failed', message: 'This upload key was already used for a different receipt. Start a new upload to change the row.', values: record.values })
      }
      continue
    }
    if (item.archivedAt) {
      results.push({ row: record.line, status: 'failed', message: `SKU “${sku}” is archived and cannot receive stock.`, values: record.values })
      continue
    }
    if (request.user.role === 'STAFF' && !allowedLocationIds.has(location.id)) {
      results.push({ row: record.line, status: 'failed', message: `You are not assigned to “${location.name}”.`, values: record.values })
      continue
    }

    try {
      await writeMovement(request.user, { itemId: item.id, kind: 'RECEIPT', quantity, locationId: location.id }, importKey, suppliedUnit)
      results.push({ row: record.line, status: 'imported', message: 'Receipt recorded in the stock ledger.', values: record.values })
    } catch (error) {
      if (error instanceof InventoryRuleError) {
        results.push({ row: record.line, status: 'failed', message: error.message, values: record.values })
      } else if (error.code === 'P2002') {
        const saved = await prisma.stockMovement.findUnique({ where: { importKey }, select: { itemId: true, kind: true, locationId: true, quantity: true } })
        const sameReceipt = saved?.itemId === item.id && saved.kind === 'RECEIPT' && saved.locationId === location.id && saved.quantity.equals(quantity)
        results.push({ row: record.line, status: sameReceipt ? 'skipped' : 'failed', message: sameReceipt ? 'This receipt was already recorded by an earlier attempt.' : 'This upload key was already used for a different receipt.', values: record.values })
      } else {
        console.error('CSV receipt import row failed:', error.name, error.code ?? 'NO_CODE')
        results.push({ row: record.line, status: 'failed', message: 'The server could not confirm this row. Retry the exact same file with the same upload key.', values: record.values })
      }
    }
  }

  return response.json({ batchId: batchHeader, headers: parsed.header, summary: summarizeImport(results), results })
}

export async function exportStockCsv(_request, response) {
  const rows = await prisma.$queryRaw`
    WITH movement_entries AS (
      SELECT "itemId", "locationId",
        CASE
          WHEN "kind" = 'RECEIPT'::"MovementKind" THEN "quantity"
          WHEN "kind" = 'ISSUE'::"MovementKind" THEN -"quantity"
          WHEN "kind" = 'ADJUSTMENT'::"MovementKind" AND "adjustmentDirection" = 'INCREASE'::"AdjustmentDirection" THEN "quantity"
          WHEN "kind" = 'ADJUSTMENT'::"MovementKind" AND "adjustmentDirection" = 'DECREASE'::"AdjustmentDirection" THEN -"quantity"
          ELSE 0
        END AS "delta"
      FROM "StockMovement" WHERE "kind" <> 'TRANSFER'::"MovementKind"
      UNION ALL
      SELECT "itemId", "sourceLocationId" AS "locationId", -"quantity" AS "delta"
      FROM "StockMovement" WHERE "kind" = 'TRANSFER'::"MovementKind"
      UNION ALL
      SELECT "itemId", "destinationLocationId" AS "locationId", "quantity" AS "delta"
      FROM "StockMovement" WHERE "kind" = 'TRANSFER'::"MovementKind"
    )
    SELECT item."sku", item."name" AS "itemName", category."name" AS "category",
      item."unitOfMeasure", location."name" AS "location",
      COALESCE(SUM(movement_entries."delta"), 0)::text AS "onHand",
      (item."archivedAt" IS NOT NULL) AS "archived"
    FROM "Item" AS item
    JOIN "Category" AS category ON category."id" = item."categoryId"
    CROSS JOIN "Location" AS location
    LEFT JOIN movement_entries ON movement_entries."itemId" = item."id" AND movement_entries."locationId" = location."id"
    GROUP BY item."id", item."sku", item."name", item."unitOfMeasure", item."archivedAt",
      category."id", category."name", location."id", location."name"
    ORDER BY item."sku", location."name"
  `
  const csvRows = [
    ['SKU', 'Item name', 'Category', 'Unit of measure', 'Location', 'On hand', 'Archived'],
    ...rows.map((row) => [row.sku, row.itemName, row.category, row.unitOfMeasure, row.location, row.onHand, row.archived ? 'Yes' : 'No']),
  ]
  const date = new Date().toISOString().slice(0, 10)
  response.setHeader('Content-Type', 'text/csv; charset=utf-8')
  response.setHeader('Content-Disposition', `attachment; filename="stock-position-${date}.csv"`)
  return response.send(`\uFEFF${toCsv(csvRows)}`)
}

export async function getItemMovements(request, response) {
  const options = parseListOptions(request.query)
  if (!options) return sendValidationError(response, 'Use a positive page and a pageSize between 1 and 100.')
  const item = await prisma.item.findUnique({ where: { id: request.params.itemId }, select: { id: true } })
  if (!item) return response.status(404).json({ error: 'Item not found.' })

  const where = { itemId: item.id }
  if (request.user.role === 'STAFF') {
    const assignments = await prisma.staffLocation.findMany({
      where: { userId: request.user.id },
      select: { locationId: true },
    })
    const ids = assignments.map(({ locationId }) => locationId)
    where.OR = [
      { locationId: { in: ids } },
      { sourceLocationId: { in: ids } },
      { destinationLocationId: { in: ids } },
    ]
  }

  const [total, movements] = await prisma.$transaction([
    prisma.stockMovement.count({ where }),
    prisma.stockMovement.findMany({
      where,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      skip: (options.page - 1) * options.pageSize,
      take: options.pageSize,
      include: {
        recordedBy: { select: { id: true, name: true } },
        location: { select: { id: true, name: true } },
        sourceLocation: { select: { id: true, name: true } },
        destinationLocation: { select: { id: true, name: true } },
      },
    }),
  ])
  return response.json({ movements, page: options.page, pageSize: options.pageSize, total })
}

export async function getItemStock(request, response) {
  const item = await prisma.item.findUnique({
    where: { id: request.params.itemId },
    select: { id: true, name: true, sku: true, unitOfMeasure: true, reorderLevel: true },
  })
  if (!item) return response.status(404).json({ error: 'Item not found.' })

  const requestedLocationIds = [...new Set((Array.isArray(request.query.locationId) ? request.query.locationId : request.query.locationId ? [request.query.locationId] : [])
    .filter((id) => typeof id === 'string' && id.length <= 100))]
  const where = {
    ...(request.user.role === 'MANAGER' ? {} : { assignments: { some: { userId: request.user.id } } }),
    ...(requestedLocationIds.length ? { id: { in: requestedLocationIds } } : {}),
  }
  const locations = await prisma.location.findMany({ where, orderBy: { name: 'asc' }, select: { id: true, name: true } })
  const thresholds = await prisma.itemLocationThreshold.findMany({
    where: { itemId: item.id, locationId: { in: locations.map(({ id }) => id) } },
    select: { locationId: true, reorderLevel: true },
  })
  const thresholdByLocation = new Map(thresholds.map(({ locationId, reorderLevel }) => [locationId, reorderLevel]))
  const stock = []
  for (const location of locations) {
    const thresholdOverride = thresholdByLocation.get(location.id)
    stock.push({
      ...location,
      quantity: (await getLocationBalance(prisma, item.id, location.id)).toString(),
      reorderLevel: (thresholdOverride ?? item.reorderLevel).toString(),
      defaultReorderLevel: item.reorderLevel.toString(),
      usesDefaultReorderLevel: !thresholdOverride,
    })
  }

  return response.json({ item, stock })
}

export async function setItemLocationReorderLevel(request, response) {
  const body = objectBody(request.body)
  if (!body) return sendValidationError(response, 'Provide a valid reorder level or select the item default.')
  const useDefault = body.useDefault === true
  const reorderLevel = useDefault ? null : decimalValue(body.reorderLevel, { allowZero: true })
  if (!useDefault && !reorderLevel) return sendValidationError(response, 'Reorder level must be a non-negative number with at most 3 decimal places.')

  try {
    const result = await prisma.$transaction(async (tx) => {
      const [item, location] = await Promise.all([
        tx.item.findUnique({ where: { id: request.params.itemId }, select: { id: true, reorderLevel: true } }),
        tx.location.findUnique({ where: { id: request.params.locationId }, select: { id: true, name: true } }),
      ])
      if (!item) return { error: 'Item not found.', status: 404 }
      if (!location) return { error: 'Location not found.', status: 404 }

      const key = { itemId_locationId: { itemId: item.id, locationId: location.id } }
      const existing = await tx.itemLocationThreshold.findUnique({ where: key, select: { reorderLevel: true } })
      const oldLevel = existing?.reorderLevel ?? item.reorderLevel
      if (useDefault) await tx.itemLocationThreshold.deleteMany({ where: { itemId: item.id, locationId: location.id } })
      else await tx.itemLocationThreshold.upsert({
        where: key,
        create: { itemId: item.id, locationId: location.id, reorderLevel },
        update: { reorderLevel },
      })

      const newLevel = useDefault ? item.reorderLevel : reorderLevel
      if (!oldLevel.equals(newLevel)) {
        await tx.itemHistory.create({
          data: {
            itemId: item.id,
            actorId: request.user.id,
            kind: 'FIELD_CHANGE',
            fieldName: 'Location reorder level',
            oldValue: `${location.name}: ${oldLevel.toString()}`,
            newValue: `${location.name}: ${newLevel.toString()}`,
          },
        })
      }

      const balance = await getLocationBalance(tx, item.id, location.id)
      if (balance.gte(newLevel)) {
        await tx.lowStockAlertState.updateMany({
          where: { itemId: item.id, locationId: location.id, dismissedAt: { not: null } },
          data: { dismissedAt: null, dismissedById: null },
        })
      }

      return { reorderLevel: newLevel.toString(), usesDefaultReorderLevel: useDefault, quantity: balance.toString() }
    })
    if (result.error) return response.status(result.status).json({ error: result.error })
    return response.json(result)
  } catch (error) {
    return handlePrismaError(error, response)
  }
}

export async function getLowStockAlerts(_request, response) {
  const rows = await prisma.$queryRaw`
    SELECT
      item."id" AS "itemId",
      item."name" AS "itemName",
      item."sku" AS "sku",
      item."unitOfMeasure" AS "unitOfMeasure",
      location."id" AS "locationId",
      location."name" AS "locationName",
      COALESCE(SUM(CASE
        WHEN movement."kind" = 'RECEIPT'::"MovementKind" AND movement."locationId" = location."id" THEN movement."quantity"
        WHEN movement."kind" = 'ISSUE'::"MovementKind" AND movement."locationId" = location."id" THEN -movement."quantity"
        WHEN movement."kind" = 'ADJUSTMENT'::"MovementKind" AND movement."locationId" = location."id" AND movement."adjustmentDirection" = 'INCREASE'::"AdjustmentDirection" THEN movement."quantity"
        WHEN movement."kind" = 'ADJUSTMENT'::"MovementKind" AND movement."locationId" = location."id" AND movement."adjustmentDirection" = 'DECREASE'::"AdjustmentDirection" THEN -movement."quantity"
        WHEN movement."kind" = 'TRANSFER'::"MovementKind" AND movement."destinationLocationId" = location."id" THEN movement."quantity"
        WHEN movement."kind" = 'TRANSFER'::"MovementKind" AND movement."sourceLocationId" = location."id" THEN -movement."quantity"
        ELSE 0
      END), 0)::text AS "quantity",
      COALESCE(threshold."reorderLevel", item."reorderLevel")::text AS "reorderLevel",
      state."dismissedAt" AS "dismissedAt"
    FROM "Item" AS item
    CROSS JOIN "Location" AS location
    LEFT JOIN "ItemLocationThreshold" AS threshold
      ON threshold."itemId" = item."id" AND threshold."locationId" = location."id"
    LEFT JOIN "StockMovement" AS movement
      ON movement."itemId" = item."id"
      AND (movement."locationId" = location."id" OR movement."sourceLocationId" = location."id" OR movement."destinationLocationId" = location."id")
    LEFT JOIN "LowStockAlertState" AS state
      ON state."itemId" = item."id" AND state."locationId" = location."id"
    WHERE item."archivedAt" IS NULL
    GROUP BY item."id", location."id", threshold."reorderLevel", item."reorderLevel", state."dismissedAt"
    HAVING COALESCE(SUM(CASE
      WHEN movement."kind" = 'RECEIPT'::"MovementKind" AND movement."locationId" = location."id" THEN movement."quantity"
      WHEN movement."kind" = 'ISSUE'::"MovementKind" AND movement."locationId" = location."id" THEN -movement."quantity"
      WHEN movement."kind" = 'ADJUSTMENT'::"MovementKind" AND movement."locationId" = location."id" AND movement."adjustmentDirection" = 'INCREASE'::"AdjustmentDirection" THEN movement."quantity"
      WHEN movement."kind" = 'ADJUSTMENT'::"MovementKind" AND movement."locationId" = location."id" AND movement."adjustmentDirection" = 'DECREASE'::"AdjustmentDirection" THEN -movement."quantity"
      WHEN movement."kind" = 'TRANSFER'::"MovementKind" AND movement."destinationLocationId" = location."id" THEN movement."quantity"
      WHEN movement."kind" = 'TRANSFER'::"MovementKind" AND movement."sourceLocationId" = location."id" THEN -movement."quantity"
      ELSE 0
    END), 0) < COALESCE(threshold."reorderLevel", item."reorderLevel")
      AND COALESCE(threshold."reorderLevel", item."reorderLevel") > 0
      AND state."dismissedAt" IS NULL
    ORDER BY location."name", item."name"
  `
  const alerts = rows.map((row) => ({ ...row, quantity: String(row.quantity), reorderLevel: String(row.reorderLevel) }))
  return response.json({ alerts, count: alerts.length })
}

function utcWeekStart(date) {
  const start = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()))
  const daysSinceMonday = (start.getUTCDay() + 6) % 7
  start.setUTCDate(start.getUTCDate() - daysSinceMonday)
  return start
}

function dateKey(date) {
  return date.toISOString().slice(0, 10)
}

export async function getDashboardSummary(_request, response) {
  const now = new Date()
  const todayStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()))
  const currentWeekStart = utcWeekStart(now)
  const nextWeekStart = new Date(currentWeekStart)
  nextWeekStart.setUTCDate(nextWeekStart.getUTCDate() + 7)
  const [summary] = await prisma.$queryRaw`
      SELECT
        (SELECT COUNT(*)::int FROM "Item" WHERE "archivedAt" IS NULL) AS "activeItems",
        (SELECT COUNT(*)::int FROM "Location") AS "locations",
        (SELECT COUNT(*)::int FROM "Category") AS "categories",
        (SELECT COUNT(*)::int FROM "User" WHERE "role" = 'STAFF'::"UserRole") AS "staff",
        (SELECT COUNT(*)::int FROM "StockMovement" WHERE "createdAt" >= ${todayStart}) AS "movementsToday",
        (SELECT COUNT(DISTINCT "itemId")::int FROM "StockMovement"
          WHERE "createdAt" >= ${currentWeekStart} AND "createdAt" < ${nextWeekStart}) AS "distinctItemsMovedThisWeek",
        (
          SELECT COUNT(*)::int FROM (
            SELECT
              COALESCE(SUM(CASE
                WHEN movement."kind" = 'RECEIPT'::"MovementKind" AND movement."locationId" = location."id" THEN movement."quantity"
                WHEN movement."kind" = 'ISSUE'::"MovementKind" AND movement."locationId" = location."id" THEN -movement."quantity"
                WHEN movement."kind" = 'ADJUSTMENT'::"MovementKind" AND movement."locationId" = location."id" AND movement."adjustmentDirection" = 'INCREASE'::"AdjustmentDirection" THEN movement."quantity"
                WHEN movement."kind" = 'ADJUSTMENT'::"MovementKind" AND movement."locationId" = location."id" AND movement."adjustmentDirection" = 'DECREASE'::"AdjustmentDirection" THEN -movement."quantity"
                WHEN movement."kind" = 'TRANSFER'::"MovementKind" AND movement."destinationLocationId" = location."id" THEN movement."quantity"
                WHEN movement."kind" = 'TRANSFER'::"MovementKind" AND movement."sourceLocationId" = location."id" THEN -movement."quantity"
                ELSE 0
              END), 0) AS "quantity",
              COALESCE(threshold."reorderLevel", item."reorderLevel") AS "reorderLevel",
              state."dismissedAt"
            FROM "Item" AS item
            CROSS JOIN "Location" AS location
            LEFT JOIN "ItemLocationThreshold" AS threshold
              ON threshold."itemId" = item."id" AND threshold."locationId" = location."id"
            LEFT JOIN "StockMovement" AS movement
              ON movement."itemId" = item."id"
              AND (movement."locationId" = location."id" OR movement."sourceLocationId" = location."id" OR movement."destinationLocationId" = location."id")
            LEFT JOIN "LowStockAlertState" AS state
              ON state."itemId" = item."id" AND state."locationId" = location."id"
            WHERE item."archivedAt" IS NULL
            GROUP BY item."id", location."id", threshold."reorderLevel", item."reorderLevel", state."dismissedAt"
          ) AS location_stock
          WHERE location_stock."reorderLevel" > 0
            AND location_stock."quantity" < location_stock."reorderLevel"
            AND location_stock."dismissedAt" IS NULL
        ) AS "lowStockItems"
  `

  return response.json({
    metrics: {
      activeItems: Number(summary.activeItems),
      lowStockItems: Number(summary.lowStockItems),
      movementsToday: Number(summary.movementsToday),
      distinctItemsMovedThisWeek: Number(summary.distinctItemsMovedThisWeek),
      locations: Number(summary.locations),
      categories: Number(summary.categories),
      staff: Number(summary.staff),
    },
  })
}

export async function getDashboardAnalytics(_request, response) {
  const now = new Date()
  const usageStart = new Date(now.getTime() - (30 * 24 * 60 * 60 * 1000))
  const currentWeekStart = utcWeekStart(now)
  const chartStart = new Date(currentWeekStart)
  chartStart.setUTCDate(chartStart.getUTCDate() - (7 * 7))
  const nextWeekStart = new Date(currentWeekStart)
  nextWeekStart.setUTCDate(nextWeekStart.getUTCDate() + 7)
  const weekKeys = Array.from({ length: 8 }, (_, index) => {
    const week = new Date(chartStart)
    week.setUTCDate(week.getUTCDate() + (index * 7))
    return dateKey(week)
  })

  const [weeklyRows, breakdownRows, recentMovements, usageRows] = await Promise.all([
    prisma.$queryRaw`
      WITH units AS (
        SELECT DISTINCT "unitOfMeasure"
        FROM "Item"
        WHERE "archivedAt" IS NULL
      ), activity AS (
        SELECT to_char(date_trunc('week', movement."createdAt"), 'YYYY-MM-DD') AS "weekStart",
          item."unitOfMeasure" AS "unitOfMeasure",
          SUM(CASE WHEN movement."kind" = 'RECEIPT'::"MovementKind" THEN movement."quantity" ELSE 0 END)::text AS "receipts",
          SUM(CASE WHEN movement."kind" = 'ISSUE'::"MovementKind" THEN movement."quantity" ELSE 0 END)::text AS "issues"
        FROM "StockMovement" AS movement
        JOIN "Item" AS item ON item."id" = movement."itemId"
        WHERE item."archivedAt" IS NULL
          AND movement."kind" IN ('RECEIPT'::"MovementKind", 'ISSUE'::"MovementKind")
          AND movement."createdAt" >= ${chartStart} AND movement."createdAt" < ${nextWeekStart}
        GROUP BY date_trunc('week', movement."createdAt"), item."unitOfMeasure"
      )
      SELECT units."unitOfMeasure", activity."weekStart", activity."receipts", activity."issues"
      FROM units LEFT JOIN activity ON activity."unitOfMeasure" = units."unitOfMeasure"
      ORDER BY units."unitOfMeasure", activity."weekStart"
    `,
    prisma.$queryRaw`
      WITH movement_entries AS (
        SELECT "itemId", "locationId",
          CASE
            WHEN "kind" = 'RECEIPT'::"MovementKind" THEN "quantity"
            WHEN "kind" = 'ISSUE'::"MovementKind" THEN -"quantity"
            WHEN "kind" = 'ADJUSTMENT'::"MovementKind" AND "adjustmentDirection" = 'INCREASE'::"AdjustmentDirection" THEN "quantity"
            WHEN "kind" = 'ADJUSTMENT'::"MovementKind" AND "adjustmentDirection" = 'DECREASE'::"AdjustmentDirection" THEN -"quantity"
            ELSE 0
          END AS "delta"
        FROM "StockMovement"
        WHERE "kind" <> 'TRANSFER'::"MovementKind"
        UNION ALL
        SELECT "itemId", "sourceLocationId" AS "locationId", -"quantity" AS "delta"
        FROM "StockMovement" WHERE "kind" = 'TRANSFER'::"MovementKind"
        UNION ALL
        SELECT "itemId", "destinationLocationId" AS "locationId", "quantity" AS "delta"
        FROM "StockMovement" WHERE "kind" = 'TRANSFER'::"MovementKind"
      ), location_balances AS (
        SELECT item."id" AS "itemId", item."unitOfMeasure" AS "unitOfMeasure",
          category."id" AS "categoryId", category."name" AS "categoryName",
          location."id" AS "locationId", location."name" AS "locationName",
          COALESCE(SUM(movement_entries."delta"), 0) AS "onHand"
        FROM "Item" AS item
        JOIN "Category" AS category ON category."id" = item."categoryId"
        CROSS JOIN "Location" AS location
        LEFT JOIN movement_entries ON movement_entries."itemId" = item."id" AND movement_entries."locationId" = location."id"
        WHERE item."archivedAt" IS NULL
        GROUP BY item."id", item."unitOfMeasure", category."id", location."id"
      )
      SELECT CASE WHEN GROUPING("categoryId") = 0 THEN 'category' ELSE 'location' END AS "groupType",
        CASE WHEN GROUPING("categoryId") = 0 THEN "categoryId" ELSE "locationId" END AS "groupId",
        CASE WHEN GROUPING("categoryId") = 0 THEN "categoryName" ELSE "locationName" END AS "groupName",
        "unitOfMeasure",
        SUM("onHand")::text AS "onHand",
        COUNT(DISTINCT "itemId") FILTER (WHERE "onHand" > 0)::int AS "itemsWithStock"
      FROM location_balances
      WHERE "onHand" > 0
      GROUP BY GROUPING SETS (("categoryId", "categoryName", "unitOfMeasure"), ("locationId", "locationName", "unitOfMeasure"))
      ORDER BY "groupType", "groupName", "unitOfMeasure"
    `,
    prisma.stockMovement.findMany({
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: 6,
      include: {
        item: { select: { id: true, name: true, sku: true, unitOfMeasure: true } },
        recordedBy: { select: { id: true, name: true } },
        location: { select: { id: true, name: true } },
        sourceLocation: { select: { id: true, name: true } },
        destinationLocation: { select: { id: true, name: true } },
      },
    }),
    prisma.$queryRaw`
      WITH item_usage AS (
        SELECT location."id" AS "locationId", location."name" AS "locationName",
          item."id" AS "itemId", item."name" AS "itemName", item."sku" AS "sku",
          item."unitOfMeasure" AS "unitOfMeasure",
          SUM(movement."quantity")::text AS "quantity", COUNT(*)::int AS "entries"
        FROM "StockMovement" AS movement
        JOIN "Item" AS item ON item."id" = movement."itemId" AND item."archivedAt" IS NULL
        JOIN "Location" AS location ON location."id" = movement."locationId"
        WHERE movement."kind" = 'ISSUE'::"MovementKind" AND movement."createdAt" >= ${usageStart}
        GROUP BY location."id", item."id"
      ), ranked_usage AS (
        SELECT *, ROW_NUMBER() OVER (PARTITION BY "locationId" ORDER BY "quantity"::numeric DESC, "entries" DESC, "itemName") AS "rank"
        FROM item_usage
      )
      SELECT "locationId", "locationName", "itemId", "itemName", "sku", "unitOfMeasure", "quantity", "entries", "rank"
      FROM ranked_usage
      WHERE "rank" <= 5
      ORDER BY "locationName", "rank"
    `,
  ])

  const weeklyActivity = weeklyRows.filter(({ weekStart }) => weekStart !== null)
  const unitRows = [...new Set(weeklyRows.map(({ unitOfMeasure }) => unitOfMeasure))]
    .map((unitOfMeasure) => ({ unitOfMeasure }))
  const weeklyByUnit = unitRows.map(({ unitOfMeasure }) => {
    const byWeek = new Map(weeklyActivity.filter((row) => row.unitOfMeasure === unitOfMeasure).map((row) => [row.weekStart, row]))
    return {
      unitOfMeasure,
      weeks: weekKeys.map((weekStart) => {
        const row = byWeek.get(weekStart)
        return { weekStart, receipts: row?.receipts ?? '0', issues: row?.issues ?? '0' }
      }),
    }
  })

  const categoryBreakdown = breakdownRows.filter((row) => row.groupType === 'category').map(({ groupId, groupName, unitOfMeasure, onHand, itemsWithStock }) => ({
    id: groupId, name: groupName, unitOfMeasure, onHand: String(onHand), itemsWithStock,
  }))
  const locationBreakdown = breakdownRows.filter((row) => row.groupType === 'location').map(({ groupId, groupName, unitOfMeasure, onHand, itemsWithStock }) => ({
    id: groupId, name: groupName, unitOfMeasure, onHand: String(onHand), itemsWithStock,
  }))
  const usageByLocation = []
  for (const row of usageRows) {
    let location = usageByLocation.find((entry) => entry.id === row.locationId)
    if (!location) {
      location = { id: row.locationId, name: row.locationName, items: [] }
      usageByLocation.push(location)
    }
    location.items.push({ id: row.itemId, name: row.itemName, sku: row.sku, unitOfMeasure: row.unitOfMeasure, quantity: String(row.quantity), entries: row.entries })
  }

  return response.json({
    weeks: weekKeys,
    units: unitRows.map(({ unitOfMeasure }) => unitOfMeasure),
    weeklyByUnit,
    categoryBreakdown,
    locationBreakdown,
    usageByLocation,
    recentMovements,
  })
}

export async function dismissLowStockAlert(request, response) {
  try {
    const result = await prisma.$transaction(async (tx) => {
      const [item, location] = await Promise.all([
        tx.item.findUnique({ where: { id: request.params.itemId }, select: { id: true, archivedAt: true, reorderLevel: true } }),
        tx.location.findUnique({ where: { id: request.params.locationId }, select: { id: true } }),
      ])
      if (!item || item.archivedAt) return { error: 'Active item not found.', status: 404 }
      if (!location) return { error: 'Location not found.', status: 404 }

      const override = await tx.itemLocationThreshold.findUnique({
        where: { itemId_locationId: { itemId: item.id, locationId: location.id } },
        select: { reorderLevel: true },
      })
      const threshold = override?.reorderLevel ?? item.reorderLevel
      const balance = await getLocationBalance(tx, item.id, location.id)
      if (threshold.lte(0) || balance.gte(threshold)) return { error: 'This item is no longer below its reorder level here.', status: 409 }

      const state = await tx.lowStockAlertState.upsert({
        where: { itemId_locationId: { itemId: item.id, locationId: location.id } },
        create: { itemId: item.id, locationId: location.id, dismissedAt: new Date(), dismissedById: request.user.id },
        update: { dismissedAt: new Date(), dismissedById: request.user.id },
        select: { itemId: true, locationId: true, dismissedAt: true },
      })
      return { state }
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable })
    if (result.error) return response.status(result.status).json({ error: result.error })
    return response.json({ dismissed: true, alert: result.state })
  } catch (error) {
    return handlePrismaError(error, response)
  }
}

export async function addItemNote(request, response) {
  const body = objectBody(request.body)
  const note = cleanText(body?.note, 2000, { required: true })
  if (!note) return sendValidationError(response, 'A note is required (up to 2,000 characters).')
  const item = await prisma.item.findUnique({ where: { id: request.params.itemId }, select: { id: true } })
  if (!item) return response.status(404).json({ error: 'Item not found.' })

  const event = await prisma.itemHistory.create({
    data: { itemId: item.id, actorId: request.user.id, kind: 'NOTE', note },
    select: { id: true, kind: true, note: true, createdAt: true, actor: { select: { id: true, name: true } } },
  })
  return response.status(201).json({ event })
}

export async function getItemHistory(request, response) {
  const options = parseListOptions(request.query)
  if (!options) return sendValidationError(response, 'Use a positive page and a pageSize between 1 and 100.')
  const item = await prisma.item.findUnique({ where: { id: request.params.itemId }, select: { id: true } })
  if (!item) return response.status(404).json({ error: 'Item not found.' })

  const [total, events] = await prisma.$transaction([
    prisma.itemHistory.count({ where: { itemId: item.id } }),
    prisma.itemHistory.findMany({
      where: { itemId: item.id },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      skip: (options.page - 1) * options.pageSize,
      take: options.pageSize,
      include: { actor: { select: { id: true, name: true } } },
    }),
  ])
  return response.json({ events, page: options.page, pageSize: options.pageSize, total })
}
