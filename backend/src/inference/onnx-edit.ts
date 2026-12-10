/**
 * Derives smaller live networks from the published files.
 *
 * The published exports have a fixed square input, and YOLOP also has a detection head that live monitoring does not
 * need. A 16:9 frame fills only 56 % of a square. This file edits the ONNX protobuf directly, so setup needs no other
 * language or tool. Weights are copied byte for byte.
 */
type Field = { no: number; wire: number; raw: Buffer; body: Buffer; varint: number }

function varint(b: Buffer, at: number): [number, number] {
  let value = 0, scale = 1, i = at
  for (;;) {
    const c = b[i++]
    if (c === undefined) throw new Error('truncated protobuf')
    value += (c & 0x7f) * scale
    if (c < 0x80) return [value, i]
    scale *= 128
  }
}

function fields(b: Buffer): Field[] {
  const out: Field[] = []
  let i = 0
  while (i < b.length) {
    const start = i
    let key: number, body = b.subarray(0, 0), num = 0
    ;[key, i] = varint(b, i)
    const wire = key & 7
    if (wire === 0) [num, i] = varint(b, i)
    else if (wire === 1) i += 8
    else if (wire === 5) i += 4
    else if (wire === 2) {
      let n: number
      ;[n, i] = varint(b, i)
      body = b.subarray(i, i + n)
      i += n
    } else throw new Error(`unsupported protobuf wire type ${wire}`)
    if (i > b.length) throw new Error('truncated protobuf')
    out.push({ no: key >>> 3, wire, raw: b.subarray(start, i), body, varint: num })
  }
  return out
}

function encodeVarint(n: number): Buffer {
  const out: number[] = []
  while (n >= 128) { out.push((n % 128) | 128); n = Math.floor(n / 128) }
  out.push(n)
  return Buffer.from(out)
}

const message = (no: number, body: Buffer): Buffer => Buffer.concat([encodeVarint(no * 8 + 2), encodeVarint(body.length), body])
const text = (no: number, s: string): Buffer => message(no, Buffer.from(s))
const strings = (f: Field[], no: number): string[] => f.filter((x) => x.no === no).map((x) => x.body.toString())

/** ValueInfoProto of a float tensor. A string dimension is free, a number is fixed. */
function valueInfo(name: string, dims: (number | string)[]): Buffer {
  const shape = Buffer.concat(dims.map((d) => message(1, typeof d === 'number' ? Buffer.concat([Buffer.from([8]), encodeVarint(d)]) : text(2, d))))
  const tensor = Buffer.concat([Buffer.from([8, 1]), message(2, shape)])
  return Buffer.concat([text(1, name), message(2, message(1, tensor))])
}

/** Keeps only the nodes that the outputs depend on, and gives the input a free height and width. */
export function freeSize(model: Buffer, input: string, shapes: Record<string, (number | string)[]>): Buffer {
  const outputs = Object.keys(shapes)
  const top = fields(model)
  const graphField = top.find((f) => f.no === 7)
  if (!graphField) throw new Error('not an ONNX model')
  const graph = fields(graphField.body)
  const nodes = graph.filter((f) => f.no === 1).map((f) => {
    const n = fields(f.body)
    return { raw: f.raw, inputs: strings(n, 1), outputs: strings(n, 2) }
  })
  const needed = new Set(outputs)
  const keep = new Set<number>()
  for (let i = nodes.length - 1; i >= 0; i--) { // nodes are stored in topological order
    const n = nodes[i]!
    if (n.outputs.some((o) => needed.has(o))) {
      keep.add(i)
      n.inputs.forEach((x) => needed.add(x))
    }
  }
  const made = new Set(nodes.flatMap((n) => n.outputs))
  for (const o of outputs) if (!made.has(o)) throw new Error(`the model has no output named ${o}`)
  let k = -1
  const body: Buffer[] = []
  for (const f of graph) {
    if (f.no === 1) { if (keep.has(++k)) body.push(f.raw) }
    else if (f.no === 5) { if (needed.has(strings(fields(f.body), 8)[0] ?? '')) body.push(f.raw) }
    else if (f.no === 11 || f.no === 12 || f.no === 13) continue // shapes are rewritten below
    else body.push(f.raw)
  }
  body.push(message(11, valueInfo(input, [1, 3, 'height', 'width'])))
  for (const o of outputs) body.push(message(12, valueInfo(o, shapes[o]!)))
  return Buffer.concat(top.map((f) => (f === graphField ? message(7, Buffer.concat(body)) : f.raw)))
}
