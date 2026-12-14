// Run with Node 22.18+ from the project root after editing the procedural models.
import { writeFile } from 'node:fs/promises'
import { Mesh, MeshStandardMaterial, Scene } from 'three'
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { getModel } from '../models.ts'

// The exporter uses the browser FileReader API to concatenate binary chunks.
globalThis.FileReader ??= class {
  async readAsArrayBuffer(blob) {
    this.result = await blob.arrayBuffer()
    this.onloadend()
  }
}

const scene = new Scene()
const ivory = new MeshStandardMaterial({ color: 0xeee2cb, roughness: 0.28 })
const gold = new MeshStandardMaterial({ color: 0xe7b457, metalness: 0.86, roughness: 0.26 })
const expected = new Map()
for (const [i, kind] of [...'kqbnrp'].entries()) {
  const model = getModel(kind)
  for (const [name, geo] of Object.entries(model)) {
    const mesh = new Mesh(geo, name === 'body' ? ivory : gold)
    mesh.name = kind + '_' + name
    // Standalone previews display the full set. Each geometry stays at the origin.
    mesh.position.x = i - 2.5
    scene.add(mesh)
    expected.set(mesh.name, geo.index.count)
  }
}

const data = await new GLTFExporter().parseAsync(scene, { binary: true })
const decoded = await new GLTFLoader().parseAsync(data, '')
for (const [name, count] of expected) {
  const geo = decoded.scene.getObjectByName(name)?.geometry
  if (
    geo?.index?.count !== count ||
    !geo.attributes.position.array.every(Number.isFinite) ||
    !geo.attributes.normal.array.every(Number.isFinite)
  )
    throw new Error('Invalid mesh ' + name)
}
await writeFile(new URL('../../../public/staunton.glb', import.meta.url), new Uint8Array(data))
console.log('Wrote staunton.glb (' + data.byteLength + ' bytes, ' + expected.size + ' meshes verified)')
