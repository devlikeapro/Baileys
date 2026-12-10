import { jest } from '@jest/globals'
import type { ILogger } from '../../Utils/logger'
import { makeOfflineBatchPuller, OFFLINE_BATCH_SIZE, OFFLINE_MAX_PENDING } from '../../Utils/offline-batch-puller'

const logger = { debug: jest.fn(), warn: jest.fn() } as unknown as ILogger

const nextTick = () => new Promise(resolve => setImmediate(resolve))

describe('makeOfflineBatchPuller', () => {
	let requestBatch: jest.Mock<(count: number) => Promise<void>>
	let pending: number

	function createPuller() {
		return makeOfflineBatchPuller({ requestBatch, pendingCount: () => pending, logger })
	}

	beforeEach(() => {
		requestBatch = jest.fn<(count: number) => Promise<void>>().mockResolvedValue(undefined)
		pending = 0
	})

	it('requests the first batch on start, once', () => {
		const puller = createPuller()
		puller.start()
		puller.start()
		expect(requestBatch).toHaveBeenCalledTimes(1)
		expect(requestBatch).toHaveBeenCalledWith(OFFLINE_BATCH_SIZE)
	})

	it('does not request before start', async () => {
		const puller = createPuller()
		puller.stanzaArrived()
		puller.check()
		await nextTick()
		expect(requestBatch).not.toHaveBeenCalled()
	})

	it('keeps one request outstanding until a stanza arrives', async () => {
		const puller = createPuller()
		puller.start()
		puller.check()
		expect(requestBatch).toHaveBeenCalledTimes(1)

		puller.stanzaArrived()
		puller.stanzaArrived()
		await nextTick()
		expect(requestBatch).toHaveBeenCalledTimes(2)
	})

	it('pulls batches until <ib><offline>', async () => {
		const puller = createPuller()
		puller.start()
		for (let i = 0; i < 3; i++) {
			puller.stanzaArrived()
			await nextTick()
		}

		expect(requestBatch).toHaveBeenCalledTimes(4)

		puller.end()
		puller.stanzaArrived()
		await nextTick()
		puller.check()
		expect(requestBatch).toHaveBeenCalledTimes(4)
	})

	it('waits while too many stanzas are not processed', async () => {
		const puller = createPuller()
		puller.start()
		pending = OFFLINE_MAX_PENDING + 1
		puller.stanzaArrived()
		await nextTick()
		expect(requestBatch).toHaveBeenCalledTimes(1)

		pending = OFFLINE_MAX_PENDING
		puller.check()
		expect(requestBatch).toHaveBeenCalledTimes(2)
	})

	it('requests again after a failed request', async () => {
		requestBatch.mockRejectedValueOnce(new Error('socket closed'))
		const puller = createPuller()
		puller.start()
		await nextTick()

		puller.check()
		expect(requestBatch).toHaveBeenCalledTimes(2)
	})
})
