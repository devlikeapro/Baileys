import type { ILogger } from './logger'

export const OFFLINE_BATCH_SIZE = 200
export const OFFLINE_MAX_PENDING = 200

export type OfflineBatchPullerDeps = {
	requestBatch: (count: number) => Promise<void>
	/** offline stanzas received but not processed yet */
	pendingCount: () => number
	logger: ILogger
}

/**
 * Pulls the offline queue batch by batch until <ib><offline> arrives.
 * The server holds live stanzas back until the whole queue is pulled.
 */
export function makeOfflineBatchPuller({ requestBatch, pendingCount, logger }: OfflineBatchPullerDeps) {
	let started = false
	let done = false
	// cleared by the first stanza of the requested batch
	let outstanding = false
	let checkScheduled = false
	let batches = 0
	let received = 0
	let total: number | undefined

	const check = () => {
		if (!started || done || outstanding || pendingCount() > OFFLINE_MAX_PENDING) {
			return
		}

		outstanding = true
		batches++
		logger.info({ batch: batches, received, total, pending: pendingCount() }, 'requesting offline batch')
		requestBatch(OFFLINE_BATCH_SIZE).catch(error => {
			outstanding = false
			logger.warn({ error }, 'failed to request offline batch')
		})
	}

	return {
		/** <ib><offline_preview> received, total is its "count" */
		start(previewCount?: number) {
			if (started) {
				return
			}

			started = true
			total = previewCount
			check()
		},
		/** stanza with the "offline" attr received */
		stanzaArrived() {
			outstanding = false
			received++
			if (checkScheduled) {
				return
			}

			checkScheduled = true
			setImmediate(() => {
				checkScheduled = false
				check()
			})
		},
		/** offline stanza processed */
		check,
		/** <ib><offline> received */
		end() {
			done = true
		}
	}
}
