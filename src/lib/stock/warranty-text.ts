export function replaceBlock(text:string,old:{platform:string;accountType:string;username:string;password:string},user:string,pass:string){
 const lines=text.split("\n");
 const hits=lines.flatMap((s,i)=>s===old.platform+" · "+old.accountType && (!i||lines[i-1]==="") &&
   lines[i+1]==="Usuario: "+old.username && lines[i+2]==="Contraseña: "+old.password ? [i]:[]);
 if(!old.password||hits.length!==1||[user,pass,old.username,old.password].some(s=>/[\r\n]/.test(s)))throw Error("Entrega no identificada");
 lines.splice(hits[0]+1,2,"Usuario: "+user,"Contraseña: "+pass);
 return lines.join("\n");
}
