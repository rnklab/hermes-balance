import fs from 'node:fs'
import path from 'node:path'
import {fileURLToPath} from 'node:url'
process.chdir(fileURLToPath(new URL('..',import.meta.url)))
const assets='zepp-app/assets/balance'
const images={}
for(const s of fs.readdirSync(assets))if(s.endsWith('.png')&&!s.startsWith('preview'))images[s]='data:image/png;base64,'+fs.readFileSync(path.join(assets,s)).toString('base64')
for(const s of fs.readdirSync(path.join(assets,'ring')))if(s.endsWith('.png'))images['ring/'+s]='data:image/png;base64,'+fs.readFileSync(path.join(assets,'ring',s)).toString('base64')
const logic=['motion.js','page/scene.js','page/history.js','page/index.js'].map(s=>fs.readFileSync('zepp-app/'+s,'utf8').replace(/^import .*$/mg,'').replaceAll('export ','')).join('\n')
const license=fs.readFileSync('LICENSE','utf8').trim()
const template=fs.readFileSync('tests/screen.html','utf8').replace('<!doctype html>',`<!doctype html>\n<!--\n${license}\n-->\n`)
fs.writeFileSync('demo.html',template.replace('/*LOGIC*/',()=>logic).replace('/*SPRITES*/',()=>JSON.stringify(images)))
