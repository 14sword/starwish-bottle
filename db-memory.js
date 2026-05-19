/**
 * 星愿瓶 — 内存数据库替代（带文件持久化）
 * 无需 MongoDB，内存实现兼容接口，重启后数据不丢失
 */

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const collections = {};

const DATA_DIR = path.join(__dirname, 'data');
const DATA_FILE = path.join(DATA_DIR, 'memory-db.json');
let _saveTimer = null;
let _dirty = false;

class MemoryObjectId {
    constructor(str) {
        if (str) {
            this._id = String(str);
        } else {
            const timeHi = Date.now().toString(16).padStart(12, '0');
            const rand = crypto.randomBytes(8).toString('hex');
            this._id = timeHi + rand;
        }
    }
    toString() { return this._id; }
    toHexString() { return this._id; }
}

function fieldMatch(docVal, queryVal) {
    if (queryVal === null || queryVal === undefined) return docVal === queryVal;
    if (queryVal instanceof MemoryObjectId) return String(docVal) === queryVal.toString();
    if (queryVal instanceof RegExp) return queryVal.test(String(docVal));
    if (Array.isArray(docVal) && !Array.isArray(queryVal))
        return docVal.some(v => v === queryVal);
    if (typeof queryVal === 'object' && queryVal !== null) {
        for (const [op, val] of Object.entries(queryVal)) {
            switch (op) {
                case '$eq': if (!fieldMatch(docVal, val)) return false; break;
                case '$ne':
                    if (val instanceof RegExp) {
                        if (val.test(String(docVal))) return false;
                    } else if (Array.isArray(docVal)) {
                        if (docVal.includes(val)) return false;
                    } else if (docVal === val) {
                        return false;
                    }
                    break;
                case '$gt': if (!(new Date(docVal) > new Date(val))) return false; break;
                case '$gte': if (!(new Date(docVal) >= new Date(val))) return false; break;
                case '$lt': if (!(new Date(docVal) < new Date(val))) return false; break;
                case '$lte': if (!(new Date(docVal) <= new Date(val))) return false; break;
                case '$in': if (!Array.isArray(val) || !val.some(v => fieldMatch(docVal, v))) return false; break;
                case '$nin': if (Array.isArray(val) && val.some(v => fieldMatch(docVal, v))) return false; break;
                case '$regex': if (!new RegExp(val).test(String(docVal))) return false; break;
                case '$exists': if (val ? (docVal === undefined || docVal === null) : (docVal !== undefined && docVal !== null)) return false; break;
                case '$size': if (!Array.isArray(docVal) || docVal.length !== val) return false; break;
                case '$all': if (!Array.isArray(docVal) || !val.every(v => docVal.some(d => fieldMatch(d, v)))) return false; break;
                default: if (!fieldMatch(docVal, { $eq: queryVal[op] })) return false;
            }
        }
        return true;
    }
    return docVal === queryVal;
}

function match(doc, query) {
    if (!query) return true;
    for (const [k, v] of Object.entries(query)) {
        if (!fieldMatch(doc[k], v)) return false;
    }
    return true;
}

function sorter(spec) {
    const keys = Object.entries(spec || {});
    return (a, b) => {
        for (const [k, dir] of keys) {
            const va = a[k], vb = b[k];
            if (va !== vb) return (va > vb ? 1 : -1) * (dir === -1 ? -1 : 1);
        }
        return 0;
    };
}

function applyUpdate(doc, update) {
    for (const [op, fields] of Object.entries(update)) {
        switch (op) {
            case '$set':
                Object.assign(doc, fields);
                break;
            case '$inc':
                for (const [k, v] of Object.entries(fields))
                    doc[k] = (doc[k] || 0) + v;
                break;
            case '$addToSet':
                for (const [k, v] of Object.entries(fields)) {
                    if (!doc[k]) doc[k] = [];
                    if (!doc[k].includes(v)) doc[k].push(v);
                }
                break;
            case '$push':
                for (const [k, v] of Object.entries(fields)) {
                    if (!doc[k]) doc[k] = [];
                    if (v && typeof v === 'object' && v.$each) doc[k].push(...v.$each);
                    else doc[k].push(v);
                }
                break;
            case '$pull':
                for (const [k, v] of Object.entries(fields)) {
                    if (!Array.isArray(doc[k])) continue;
                    doc[k] = doc[k].filter(x => !fieldMatch(x, v));
                }
                break;
            case '$unset':
                for (const k of Object.keys(fields)) delete doc[k];
                break;
            case '$min':
                for (const [k, v] of Object.entries(fields))
                    if (doc[k] === undefined || doc[k] > v) doc[k] = v;
                break;
            case '$max':
                for (const [k, v] of Object.entries(fields))
                    if (doc[k] === undefined || doc[k] < v) doc[k] = v;
                break;
            case '$mul':
                for (const [k, v] of Object.entries(fields))
                    doc[k] = (doc[k] || 1) * v;
                break;
            case '$rename':
                for (const [oldK, newK] of Object.entries(fields)) {
                    if (oldK in doc) { doc[newK] = doc[oldK]; delete doc[oldK]; }
                }
                break;
        }
    }
}

// ── File Persistence ──
function _scheduleSave() {
    _dirty = true;
    if (_saveTimer) return;
    _saveTimer = setTimeout(function() {
        _saveTimer = null;
        _saveNow();
    }, 1000);
}

function _saveNow() {
    if (!_dirty) return;
    try {
        if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
        const data = {};
        for (const [name, col] of Object.entries(collections)) {
            data[name] = Array.from(col.docs.values());
        }
        fs.writeFileSync(DATA_FILE, JSON.stringify(data), 'utf8');
        _dirty = false;
    } catch (e) {
        console.warn('[DB-Memory] Save failed:', e.message);
    }
}

function _loadFromDisk() {
    try {
        if (!fs.existsSync(DATA_FILE)) return;
        const raw = JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
        for (const [name, docs] of Object.entries(raw)) {
            const col = getCollection(name);
            for (const doc of docs) {
                const id = doc._id;
                if (id && typeof id === 'object' && id._id) {
                    doc._id = new MemoryObjectId(id._id);
                } else if (typeof id === 'string') {
                    doc._id = new MemoryObjectId(id);
                }
                col.docs.set(doc._id.toString(), doc);
                col._addToUniqueIndex(doc);
            }
        }
        const total = Object.values(collections).reduce((s, c) => s + c.docs.size, 0);
        console.log('[DB-Memory] Loaded ' + total + ' documents from disk');
    } catch (e) {
        console.warn('[DB-Memory] Load failed:', e.message);
    }
}

class MemoryCollection {
    constructor(name) {
        this.name = name;
        this.docs = new Map();
        this._uniqueIndexes = new Map(); // field -> Set of values
    }

    async createIndex(fields, options) {
        if (options && options.unique) {
            const field = typeof fields === 'string' ? fields : Object.keys(fields)[0];
            if (field && !this._uniqueIndexes.has(field)) {
                this._uniqueIndexes.set(field, new Set());
                // Index existing docs
                for (const doc of this.docs.values()) {
                    if (doc[field] !== undefined && doc[field] !== null) {
                        this._uniqueIndexes.get(field).add(String(doc[field]));
                    }
                }
            }
        }
        return null;
    }

    _checkUnique(doc) {
        for (const [field, values] of this._uniqueIndexes) {
            const val = doc[field];
            if (val !== undefined && val !== null) {
                if (values.has(String(val))) {
                    const err = new Error('Duplicate key');
                    err.code = 11000;
                    err.keyPattern = { [field]: 1 };
                    err.keyValue = { [field]: val };
                    throw err;
                }
            }
        }
    }

    _addToUniqueIndex(doc) {
        for (const [field, values] of this._uniqueIndexes) {
            const val = doc[field];
            if (val !== undefined && val !== null) {
                values.add(String(val));
            }
        }
    }

    async insertOne(doc) {
        const _id = doc._id || new MemoryObjectId();
        const key = _id.toString();
        if (this.docs.has(key)) {
            const err = new Error('Duplicate key');
            err.code = 11000;
            throw err;
        }
        this._checkUnique(doc);
        const d = { _id, ...doc };
        this.docs.set(key, d);
        this._addToUniqueIndex(d);
        _scheduleSave();
        return { insertedId: _id };
    }

    find(query = {}) {
        const arr = Array.from(this.docs.values()).filter(d => match(d, query));
        let result = arr;
        return {
            sort(spec) { result = result.slice().sort(sorter(spec)); return this; },
            skip(n) { result = result.slice(n); return this; },
            limit(n) { result = result.slice(0, n); return this; },
            async toArray() { return result; },
            async count() { return result.length; }
        };
    }

    async findOne(query) {
        return Array.from(this.docs.values()).find(d => match(d, query)) || null;
    }

    async updateOne(filter, update, options = {}) {
        for (const [k, doc] of this.docs.entries()) {
            if (match(doc, filter)) {
                // Check unique constraints before update
                if (update.$set) {
                    for (const [field, val] of Object.entries(update.$set)) {
                        if (this._uniqueIndexes.has(field) && val !== undefined) {
                            const values = this._uniqueIndexes.get(field);
                            const oldVal = String(doc[field] || '');
                            const newVal = String(val);
                            if (oldVal !== newVal && values.has(newVal)) {
                                const err = new Error('Duplicate key');
                                err.code = 11000;
                                throw err;
                            }
                            if (oldVal !== newVal && doc[field] !== undefined && doc[field] !== null) values.delete(oldVal);
                            values.add(newVal);
                        }
                    }
                }
                applyUpdate(doc, update);
                _scheduleSave();
                return { matchedCount: 1, modifiedCount: 1 };
            }
        }
        // Upsert: create new document if no match found
        if (options.upsert) {
            const _id = filter._id || new MemoryObjectId();
            const newDoc = { _id };
            applyUpdate(newDoc, update);
            try { this._checkUnique(newDoc); } catch(e) {
                // If unique constraint violated, update existing doc instead
                for (const [k, doc] of this.docs.entries()) {
                    if (match(doc, filter)) {
                        applyUpdate(doc, update);
                        return { matchedCount: 1, modifiedCount: 1 };
                    }
                }
            }
            this.docs.set(_id.toString(), newDoc);
            this._addToUniqueIndex(newDoc);
            _scheduleSave();
            return { matchedCount: 0, modifiedCount: 0, upsertedId: _id };
        }
        return { matchedCount: 0, modifiedCount: 0 };
    }

    async updateMany(filter, update) {
        let modified = 0;
        for (const doc of this.docs.values()) {
            if (match(doc, filter)) {
                applyUpdate(doc, update);
                modified++;
            }
        }
        if (modified) _scheduleSave();
        return { matchedCount: modified, modifiedCount: modified };
    }

    async deleteOne(filter) {
        for (const [k, doc] of this.docs.entries()) {
            if (match(doc, filter)) {
                // Remove from unique indexes
                for (const [field, values] of this._uniqueIndexes) {
                    if (doc[field] !== undefined) values.delete(String(doc[field]));
                }
                this.docs.delete(k);
                _scheduleSave();
                return { deletedCount: 1 };
            }
        }
        return { deletedCount: 0 };
    }

    async deleteMany(filter) {
        let deleted = 0;
        for (const [k, doc] of this.docs.entries()) {
            if (match(doc, filter)) {
                this.docs.delete(k);
                deleted++;
            }
        }
        if (deleted) _scheduleSave();
        return { deletedCount: deleted };
    }

    async countDocuments(filter = {}) {
        return Array.from(this.docs.values()).filter(d => match(d, filter)).length;
    }

    async insertMany(docs) {
        const insertedIds = [];
        for (const doc of docs) {
            const _id = doc._id || new MemoryObjectId();
            const d = { _id, ...doc };
            try { this._checkUnique(d); } catch(e) { continue; }
            this.docs.set(_id.toString(), d);
            this._addToUniqueIndex(d);
            insertedIds.push(_id);
        }
        if (insertedIds.length) _scheduleSave();
        return { insertedIds };
    }

    aggregate(pipeline = []) {
        let arr = Array.from(this.docs.values());
        for (const stage of pipeline) {
            if (stage.$match) arr = arr.filter(d => match(d, stage.$match));
            if (stage.$sample && stage.$sample.size) {
                const n = Math.min(stage.$sample.size, arr.length);
                if (n > 0) {
                    // Fisher-Yates shuffle, take first n
                    const shuffled = arr.slice();
                    for (let i = shuffled.length - 1; i > 0; i--) {
                        const j = Math.floor(Math.random() * (i + 1));
                        [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
                    }
                    arr = shuffled.slice(0, n);
                } else {
                    arr = [];
                }
            }
            if (stage.$sort) arr.sort(sorter(stage.$sort));
            if (stage.$skip) arr = arr.slice(stage.$skip);
            if (stage.$limit) arr = arr.slice(0, stage.$limit);
        }
        return { async toArray() { return arr; } };
    }

    async findOneAndUpdate(filter, update, options = {}) {
        for (const [k, doc] of this.docs.entries()) {
            if (match(doc, filter)) {
                if (options.returnDocument === 'before') {
                    return { ...doc };
                }
                applyUpdate(doc, update);
                return doc;
            }
        }
        return null;
    }

}

let dbReady = false;

async function connect() {
    _loadFromDisk();
    dbReady = true;
    // Save on process exit
    process.on('exit', _saveNow);
    process.on('SIGINT', function() { _saveNow(); process.exit(0); });
    process.on('SIGTERM', function() { _saveNow(); process.exit(0); });
    console.log('[DB] Memory storage ready');
}

function getCollection(name) {
    if (!collections[name]) collections[name] = new MemoryCollection(name);
    return collections[name];
}

async function close() {
    _saveNow();
    if (_saveTimer) { clearTimeout(_saveTimer); _saveTimer = null; }
    for (const k of Object.keys(collections)) delete collections[k];
    dbReady = false;
}

async function healthCheck() {
    return { ok: true, storage: 'memory' };
}

module.exports = {
    connect, getCollection, close, healthCheck,
    ObjectId: MemoryObjectId
};