// Zepp OS doesn't expose Buffer. Only the last chunk may require base64 padding.
export const STEP = 6144
export const LIMIT = 150000
const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'
export function encode(data) {
  const a = new Uint8Array(data)
  let out = ''
  for (let i = 0; i < a.length; i += 3) {
    const w = (a[i] << 16) | ((a[i+1] || 0) << 8) | (a[i+2] || 0)
    out += alphabet[(w>>18)&63] + alphabet[(w>>12)&63] +
      (i+1 < a.length ? alphabet[(w>>6)&63] : '=') +
      (i+2 < a.length ? alphabet[w&63] : '=')
  }
  return out
}
export function validId(s) { return typeof s === 'string' && /^[a-z0-9-]{8,56}$/.test(s) }

export function assemble() {
  let current = null
  const clear = () => { current = null }
  function put(p, now) {
    if (!validId(p.rid) || !['pedido','live'].includes(p.mode) || !validId(p.sid) ||
        (p.total|0)!==p.total || p.total<1 || p.total>Math.ceil(LIMIT/STEP) ||
        (p.part|0)!==p.part || p.part<0 || p.part>=p.total ||
        typeof p.data!=='string' || !p.data.length || p.data.length>STEP*4/3 ||
        (p.part<p.total-1 && (p.data.length!==STEP*4/3 || p.data.indexOf('=')!==-1)))
      throw Error('Trecho inválido')
    if (current && now-current.at > 45000) clear()
    if (!current || current.rid !== p.rid) {
      if (p.part!==0) throw Error('Gravação interrompida')
      current = {rid:p.rid,mode:p.mode,sid:p.sid,at:now,total:p.total,parts:[]}
    }
    if (current.total!==p.total || current.sid!==p.sid || current.mode!==p.mode ||
        p.part>current.parts.length || (current.parts[p.part] && current.parts[p.part]!==p.data))
      throw Error('Ordem inválida')
    current.parts[p.part]=p.data
    if (current.parts.length!==p.total) return null
    const audio = current.parts.join('')
    if(audio.length>Math.ceil(LIMIT/3)*4)throw Error('Limite')
    clear()
    return {rid:p.rid,mode:p.mode,sid:p.sid,audio}
  }
  return {put,clear}
}
