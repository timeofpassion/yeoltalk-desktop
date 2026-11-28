const {randomUUID}=require("node:crypto")
const BASE="https://intranet.timeofpassion.com"
const ID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
function validMemoSender(event) {
  if(!event.senderFrame||event.senderFrame!==event.sender.mainFrame)return false
  try {
    const url=new URL(event.senderFrame.url)
    return url.origin===BASE&&(url.pathname==="/memos"||/^\/memo-window\/(new|[0-9a-f-]{36})$/i.test(url.pathname))
  }catch{return false}
}
function visibleBounds(bounds,displays) {
  const area=displays.find(d=>bounds&&bounds.x<d.x+d.width&&bounds.x+80>d.x&&bounds.y<d.y+d.height&&bounds.y+40>d.y)||displays[0]||{x:0,y:0,width:1440,height:900}
  const width=Math.min(area.width,Math.max(360,Number(bounds?.width)||420))
  const height=Math.min(area.height,Math.max(300,Number(bounds?.height)||520))
  return {width,height,x:Math.max(area.x,Math.min(area.x+area.width-width,Number(bounds?.x)||area.x+40)),
    y:Math.max(area.y,Math.min(area.y+area.height-height,Number(bounds?.y)||area.y+60))}
}
function createMemoWindows({createWindow,displays,load,save}) {
  let owner=null,changing=false,quitting=false
  const windows=new Map(),users=new Map()
  try {
    for(const user of load()?.users??[]) {
      if(typeof user.owner!=="string"||!Array.isArray(user.notes))continue
      users.set(user.owner,user.notes.filter(n=>ID.test(n.id)).slice(0,100).map(n=>({id:n.id,open:!!n.open,pinned:!!n.pinned,bounds:n.bounds})))
    }
  }catch{}
  const persist=()=>{try{save({users:[...users].map(([owner,notes])=>({owner,notes}))})}catch{}}
  function open(value) {
    if(!owner||!(value==="new"||ID.test(value)))return false
    const id=value==="new"?randomUUID():value
    const existing=windows.get(id)
    if(existing&&!existing.isDestroyed()){if(existing.isMinimized())existing.restore();existing.show();existing.focus();return true}
    if(windows.size>=30)return false
    const notes=users.get(owner)||[]
    let record=notes.find(n=>n.id===id)
    if(!record){record={id,open:true,pinned:false};notes.push(record);users.set(owner,notes)}
    record.open=true;record.bounds=visibleBounds(record.bounds,displays())
    const win=createWindow(BASE+(value==="new"?"/memo-window/new?draft="+id:"/memo-window/"+id),{bounds:record.bounds,pinned:record.pinned})
    windows.set(id,win)
    const remember=()=>{if(win.isDestroyed())return;record.bounds=win.getBounds();record.pinned=win.isAlwaysOnTop();persist()}
    win.on("move",remember);win.on("resize",remember)
    win.on("closed",()=>{windows.delete(id);if(!changing&&!quitting){record.open=false;persist()}})
    persist();return true
  }
  return {
    open,
    setOwner(next){
      if(next===owner)return
      changing=true
      for(const win of [...windows.values()])if(!win.isDestroyed())win.destroy()
      windows.clear();changing=false;owner=next
      if(owner)for(const note of (users.get(owner)||[]).filter(n=>n.open).slice(0,30))open(note.id)
    },
    pin(win,value){
      if(![...windows.values()].includes(win)||typeof value!=="boolean")return false
      win.setAlwaysOnTop(value);win.emit("move");return win.isAlwaysOnTop()
    },
    isMemo:win=>[...windows.values()].includes(win),
    quitting(value=true){quitting=value;persist()},
  }
}
module.exports={createMemoWindows,validMemoSender,visibleBounds}
