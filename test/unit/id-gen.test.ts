import { describe, test, expect } from "bun:test"
import { generateId } from "../../src/utils/id-gen"

describe("generateId", () => {
  describe("basic functionality", () => {
    test("generates non-empty string", () => {
      const id = generateId()

      expect(id).toBeTruthy()
      expect(typeof id).toBe("string")
      expect(id.length).toBeGreaterThan(0)
    })

    test("generates unique IDs on consecutive calls", () => {
      const id1 = generateId()
      const id2 = generateId()

      expect(id1).not.toBe(id2)
    })

    test("generates multiple unique IDs", () => {
      const ids = Array.from({ length: 100 }, () => generateId())
      const uniqueIds = new Set(ids)

      expect(uniqueIds.size).toBe(100)
    })
  })

  describe("ID format", () => {
    test("starts with lr_ prefix", () => {
      const id = generateId()

      expect(id).toMatch(/^lr_/)
    })

    test("follows lr_<timestamp>_<random> format", () => {
      const id = generateId()

      expect(id).toMatch(/^lr_\d+_[a-z0-9]+$/)
    })

    test("contains timestamp component", () => {
      const beforeTime = Date.now()
      const id = generateId()
      const afterTime = Date.now()

      const parts = id.split("_")
      const timestamp = parseInt(parts[1], 10)

      expect(timestamp).toBeGreaterThanOrEqual(beforeTime)
      expect(timestamp).toBeLessThanOrEqual(afterTime)
    })

    test("contains random component", () => {
      const id = generateId()
      const parts = id.split("_")

      expect(parts).toHaveLength(3)
      expect(parts[2]).toBeTruthy()
      expect(parts[2].length).toBeGreaterThan(0)
    })

    test("random component uses base36 characters", () => {
      const id = generateId()
      const parts = id.split("_")
      const randomPart = parts[2]

      expect(randomPart).toMatch(/^[a-z0-9]+$/)
    })

    test("random component is 6 characters", () => {
      const ids = Array.from({ length: 10 }, () => generateId())

      ids.forEach(id => {
        const parts = id.split("_")
        const randomPart = parts[2]
        expect(randomPart.length).toBe(6)
      })
    })
  })

  describe("uniqueness", () => {
    test("generates different IDs when called rapidly", () => {
      const ids: string[] = []

      for (let i = 0; i < 1000; i++) {
        ids.push(generateId())
      }

      const uniqueIds = new Set(ids)
      expect(uniqueIds.size).toBe(1000)
    })

    test("random parts differ even within same millisecond", () => {
      const ids = Array.from({ length: 10 }, () => generateId())

      const randomParts = ids.map(id => id.split("_")[2])
      const uniqueRandomParts = new Set(randomParts)

      expect(uniqueRandomParts.size).toBeGreaterThan(1)
    })

    test("timestamps increase over time", () => {
      const id1 = generateId()

      return new Promise(resolve => {
        setTimeout(() => {
          const id2 = generateId()

          const timestamp1 = parseInt(id1.split("_")[1], 10)
          const timestamp2 = parseInt(id2.split("_")[1], 10)

          expect(timestamp2).toBeGreaterThanOrEqual(timestamp1)
          resolve(undefined)
        }, 10)
      })
    })
  })

  describe("collision resistance", () => {
    test("has low collision probability with 10000 IDs", () => {
      const ids = new Set<string>()

      for (let i = 0; i < 10000; i++) {
        ids.add(generateId())
      }

      expect(ids.size).toBe(10000)
    })

    test("timestamp provides ordering", () => {
      const id1 = generateId()

      return new Promise(resolve => {
        setTimeout(() => {
          const id2 = generateId()

          const time1 = parseInt(id1.split("_")[1], 10)
          const time2 = parseInt(id2.split("_")[1], 10)

          expect(time2).toBeGreaterThan(time1)
          resolve(undefined)
        }, 5)
      })
    })

    test("random component provides uniqueness within millisecond", () => {
      const sameMs: string[] = []

      for (let i = 0; i < 100; i++) {
        sameMs.push(generateId())
      }

      const randomParts = sameMs.map(id => id.split("_")[2])
      const uniqueParts = new Set(randomParts)

      expect(uniqueParts.size).toBeGreaterThan(90)
    })
  })

  describe("consistency", () => {
    test("always has 3 parts separated by underscores", () => {
      const ids = Array.from({ length: 50 }, () => generateId())

      ids.forEach(id => {
        const parts = id.split("_")
        expect(parts).toHaveLength(3)
      })
    })

    test("prefix is always lr", () => {
      const ids = Array.from({ length: 50 }, () => generateId())

      ids.forEach(id => {
        const parts = id.split("_")
        expect(parts[0]).toBe("lr")
      })
    })

    test("timestamp is always numeric", () => {
      const ids = Array.from({ length: 50 }, () => generateId())

      ids.forEach(id => {
        const parts = id.split("_")
        const timestamp = parseInt(parts[1], 10)
        expect(isNaN(timestamp)).toBe(false)
        expect(timestamp).toBeGreaterThan(0)
      })
    })

    test("random part never empty", () => {
      const ids = Array.from({ length: 50 }, () => generateId())

      ids.forEach(id => {
        const parts = id.split("_")
        expect(parts[2]).toBeTruthy()
        expect(parts[2].length).toBeGreaterThan(0)
      })
    })
  })

  describe("edge cases", () => {
    test("works when called many times in tight loop", () => {
      const ids: string[] = []

      for (let i = 0; i < 5000; i++) {
        ids.push(generateId())
      }

      expect(ids).toHaveLength(5000)
      expect(new Set(ids).size).toBe(5000)
    })

    test("IDs can be used as object keys", () => {
      const map: Record<string, number> = {}

      for (let i = 0; i < 100; i++) {
        const id = generateId()
        map[id] = i
      }

      expect(Object.keys(map)).toHaveLength(100)
    })

    test("IDs can be sorted by timestamp component", () => {
      const ids: string[] = []

      for (let i = 0; i < 5; i++) {
        ids.push(generateId())
      }

      const timestamps = ids.map(id => parseInt(id.split("_")[1], 10))

      for (let i = 1; i < timestamps.length; i++) {
        expect(timestamps[i]).toBeGreaterThanOrEqual(timestamps[i - 1])
      }
    })
  })
})
