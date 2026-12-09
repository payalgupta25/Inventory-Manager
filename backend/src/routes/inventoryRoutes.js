import express, { Router } from 'express'
import { authenticate } from '../middleware/authenticate.js'
import { authorizeRole } from '../middleware/authorizeRole.js'
import {
  createCategory,
  createItem,
  createLocation,
  createMovement,
  dismissLowStockAlert,
  addItemNote,
  getItemHistory,
  getItemDetails,
  getItemMovements,
  getItemStock,
  getDashboardAnalytics,
  getDashboardSummary,
  exportStockCsv,
  getLowStockAlerts,
  importItemsCsv,
  importReceiptsCsv,
  listCategories,
  listItems,
  listLocations,
  listStaff,
  replaceStaffLocations,
  setItemLocationReorderLevel,
  setItemArchived,
  updateItem,
} from '../controllers/inventoryController.js'

const router = Router()

router.use(authenticate)

router.get('/categories', listCategories)
router.post('/categories', authorizeRole('MANAGER'), createCategory)

router.get('/locations', listLocations)
router.post('/locations', authorizeRole('MANAGER'), createLocation)
router.get('/staff', authorizeRole('MANAGER'), listStaff)
router.put('/staff/:userId/locations', authorizeRole('MANAGER'), replaceStaffLocations)
router.get('/dashboard/summary', authorizeRole('MANAGER'), getDashboardSummary)
router.get('/dashboard/analytics', authorizeRole('MANAGER'), getDashboardAnalytics)
router.get('/alerts/low-stock', authorizeRole('MANAGER'), getLowStockAlerts)
router.post('/alerts/low-stock/:itemId/:locationId/dismiss', authorizeRole('MANAGER'), dismissLowStockAlert)
router.post('/imports/items', authorizeRole('MANAGER'), express.text({ type: ['text/csv', 'text/plain'], limit: '1mb' }), importItemsCsv)
router.post('/imports/receipts', express.text({ type: ['text/csv', 'text/plain'], limit: '1mb' }), importReceiptsCsv)
router.get('/exports/stock.csv', authorizeRole('MANAGER'), exportStockCsv)

router.get('/items', listItems)
router.get('/items/:itemId', getItemDetails)
router.post('/items', authorizeRole('MANAGER'), createItem)
router.patch('/items/:itemId', authorizeRole('MANAGER'), updateItem)
router.post('/items/:itemId/archive', authorizeRole('MANAGER'), (request, _response, next) => {
  request.params.action = 'archive'
  next()
}, setItemArchived)
router.post('/items/:itemId/restore', authorizeRole('MANAGER'), (request, _response, next) => {
  request.params.action = 'restore'
  next()
}, setItemArchived)
router.get('/items/:itemId/stock', getItemStock)
router.put('/items/:itemId/locations/:locationId/reorder-level', authorizeRole('MANAGER'), setItemLocationReorderLevel)
router.get('/items/:itemId/movements', getItemMovements)
router.get('/items/:itemId/history', getItemHistory)
router.post('/items/:itemId/notes', addItemNote)

router.post('/movements', createMovement)

export default router
