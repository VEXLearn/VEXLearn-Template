import {unzipSync,zipSync} from './lib/runtime.js';

export function save(name,contents) {
  const link=document.createElement('a');
  link.href=URL.createObjectURL(new Blob([contents]));
  link.download=name;
  link.click();
  setTimeout(()=>URL.revokeObjectURL(link.href),1000);
}

export function zip(files) {
  const encoder=new TextEncoder();
  save('VEXLearn.zip',zipSync(Object.fromEntries(Object.entries(files).map(([name,text])=>[name,encoder.encode(text)]))));
}

export function checkName(path,files) {
  const folders=path.split('/');
  const name=folders.pop();
  if (path.length>512 || folders.some(f=>!/^[\w][\w .-]*$/.test(f) || /[. ]$/.test(f) || Object.hasOwn(Object.prototype,f)))
    throw Error('Invalid project path: '+path);
  if (!/^[a-z_][\w.-]{0,63}\.(cpp|cxx|cc|h|hpp)$/i.test(name) || /^(learn|v5|practice|v5_vcs)\.h$/i.test(name))
    throw Error('Use a simple C++ filename like drive.cpp or drive.h. Simulator headers are reserved.');
  const key=path.toLowerCase();
  if (Object.keys(files).some(f=>{
    const other=f.toLowerCase();
    return other===key || other.startsWith(key+'/') || key.startsWith(other+'/');
  })) throw Error('Duplicate or conflicting path: '+path);
  if (Object.keys(files).length>=64) throw Error('Open up to 64 files.');
}

export async function readProject(selected) {
  const files={}, decoder=new TextDecoder('utf-8',{fatal:true});
  let total=0;
  function accept(path,size) {
    const license=path==='LICENSE' || path==='LICENSE.txt';
    if ((!license && !/\.(cpp|cc|cxx|h|hpp)$/i.test(path))||/(^|\/)(vex\/include|__MACOSX|\.git|node_modules|build|cmake-build-[^/]+)\//i.test(path)) return false;
    if (size>500000 || (total+=size)>2000000) throw Error('Limit sources to 500 KB each and 2 MB total.');
    if (!license) checkName(path,files);
    files[path]='';
    return true;
  }
  for (const file of selected) {
    // The browser prefixes each relative path with the selected folder's name.
    const path=file.webkitRelativePath?.replace(/^[^/]+\//,'') || file.name;
    if (!file.webkitRelativePath && /\.zip$/i.test(file.name)) {
      if(file.size>16*1024*1024) throw Error('Select a project ZIP under 16 MiB.');
      const unpacked=unzipSync(new Uint8Array(await file.arrayBuffer()),{filter:f=>accept(f.name,f.originalSize)});
      for (const [name,bytes] of Object.entries(unpacked)) files[name]=decoder.decode(bytes);
    } else if (accept(path,file.size)) files[path]=decoder.decode(await file.arrayBuffer());
  }
  if (!Object.keys(files).some(f=>/\.(cpp|cc|cxx)$/i.test(f))) throw Error('Choose a project containing a .cpp, .cc or .cxx file.');
  return files;
}
