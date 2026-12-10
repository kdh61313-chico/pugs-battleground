// Item thumbnails: renders the real 3D item/weapon models into small images for the inventory (PUBG-style item art).
import * as THREE from 'three';
import { WEAPONS, ITEMS } from './data.js?v=1796876081';
import { weaponModel, itemModel, meleeModel } from './models.js?v=1796876081';

export class IconMaker {
  constructor(renderer) {
    this.r = renderer; this.cache = new Map(); this.W = 112; this.H = 64;
    this.scene = new THREE.Scene();
    this.scene.add(new THREE.HemisphereLight(0xffffff, 0x445566, 1.6));
    const d = new THREE.DirectionalLight(0xffffff, 2.2); d.position.set(2, 3, 2); this.scene.add(d);
    const d2 = new THREE.DirectionalLight(0x9fb8ff, 0.8); d2.position.set(-2, 1, -1); this.scene.add(d2);
    this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.01, 50);
    this.rt = new THREE.WebGLRenderTarget(this.W * 2, this.H * 2, { samples: 4 });
    this.rt.texture.colorSpace = THREE.SRGBColorSpace;
    this.buf = new Uint8Array(this.W * 2 * this.H * 2 * 4);
    this.cv = document.createElement('canvas'); this.cv.width = this.W * 2; this.cv.height = this.H * 2;
  }
  get(type) {
    if (this.cache.has(type)) return this.cache.get(type);
    let url = '';
    try { url = this.render(type); } catch (e) { url = ''; }
    this.cache.set(type, url); return url;
  }
  render(type) {
    let obj, side = false;
    if (WEAPONS[type]) { obj = weaponModel(type); side = true; }
    else if (ITEMS[type] && ITEMS[type].kind === 'melee') { obj = meleeModel(type); side = true; }
    else obj = itemModel(type);
    this.scene.add(obj); obj.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(obj); const c = box.getCenter(new THREE.Vector3()), sz = box.getSize(new THREE.Vector3());
    const cam = this.cam, asp = this.W / this.H;
    if (side) { cam.position.set(c.x - 3, c.y + 0.25, c.z); cam.lookAt(c); const half = WEAPONS[type] ? Math.max(0.6 / asp, sz.z / 2 / asp * 1.05) : Math.max(sz.z / 2 / asp, sz.y / 2) * 1.12; cam.left = -half * asp; cam.right = half * asp; cam.top = half; cam.bottom = -half; }
    else { cam.position.set(c.x + 1.6, c.y + 2.2, c.z + 2.4); cam.lookAt(c); const half = Math.max(sz.x, sz.y, sz.z) * 0.62; cam.left = -half * asp; cam.right = half * asp; cam.top = half; cam.bottom = -half; }
    cam.updateProjectionMatrix();
    const r = this.r, prevT = r.getRenderTarget(), prevC = r.getClearColor(new THREE.Color()), prevA = r.getClearAlpha(), prevS = r.shadowMap.enabled;
    r.shadowMap.enabled = false;
    r.setRenderTarget(this.rt); r.setClearColor(0x000000, 0); r.clear(); r.render(this.scene, cam);
    r.readRenderTargetPixels(this.rt, 0, 0, this.W * 2, this.H * 2, this.buf);
    r.setRenderTarget(prevT); r.setClearColor(prevC, prevA); r.shadowMap.enabled = prevS;
    this.scene.remove(obj);
    const ctx = this.cv.getContext('2d'); const img = ctx.createImageData(this.W * 2, this.H * 2); const w = this.W * 2, h = this.H * 2;
    for (let y = 0; y < h; y++) img.data.set(this.buf.subarray((h - 1 - y) * w * 4, (h - y) * w * 4), y * w * 4);
    ctx.putImageData(img, 0, 0);
    return this.cv.toDataURL('image/png');
  }
}
