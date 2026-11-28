import { Buffer } from "node:buffer";

export interface AgentImageDimensions { width: number; height: number; orientation: number; }

function checked(width:number,height:number,orientation=1):AgentImageDimensions {
 if(!Number.isInteger(width)||!Number.isInteger(height)||width<1||height<1||width>100000||height>100000) throw new Error("IMAGE_DIMENSIONS_INVALID");
 const swap=orientation>=5&&orientation<=8;
 return {width:swap?height:width,height:swap?width:height,orientation};
}
function exifOrientation(data:Buffer):number {
 if(data.length<14||data.toString("ascii",0,6)!=="Exif\0\0") return 1;
 const base=6, endian=data.toString("ascii",base,base+2), little=endian==="II";
 if(!little&&endian!=="MM") return 1;
 const r16=(o:number)=>little?data.readUInt16LE(o):data.readUInt16BE(o);
 const r32=(o:number)=>little?data.readUInt32LE(o):data.readUInt32BE(o);
 if(r16(base+2)!==42) return 1;
 const ifd=base+r32(base+4); if(ifd+2>data.length) return 1;
 const count=r16(ifd);
 for(let i=0;i<count;i++){const e=ifd+2+i*12;if(e+12>data.length)break;if(r16(e)===0x0112){const v=r16(e+8);return v>=1&&v<=8?v:1;}}
 return 1;
}
function jpeg(data:Buffer):AgentImageDimensions {
 let o=2,w=0,h=0,orientation=1;
 while(o+4<=data.length){
  if(data[o]!==0xff){o++;continue;} while(o<data.length&&data[o]===0xff)o++;
  const marker=data[o++]??0;
  if(marker===0xd8||marker===0xd9||(marker>=0xd0&&marker<=0xd7)||marker===0x01)continue;
  if(o+2>data.length)break; const len=data.readUInt16BE(o);if(len<2||o+len>data.length)break;
  const start=o+2,end=o+len;
  if(marker===0xe1)orientation=exifOrientation(data.subarray(start,end));
  if([0xc0,0xc1,0xc2,0xc3,0xc5,0xc6,0xc7,0xc9,0xca,0xcb,0xcd,0xce,0xcf].includes(marker)&&start+5<=end){h=data.readUInt16BE(start+1);w=data.readUInt16BE(start+3);break;}
  o+=len;
 }
 return checked(w,h,orientation);
}
function png(data:Buffer):AgentImageDimensions {
 if(data.length<24||data.toString("ascii",1,4)!=="PNG"||data.toString("ascii",12,16)!=="IHDR")throw new Error("IMAGE_FORMAT_INVALID");
 return checked(data.readUInt32BE(16),data.readUInt32BE(20));
}
function webp(data:Buffer):AgentImageDimensions {
 if(data.length<30||data.toString("ascii",0,4)!=="RIFF"||data.toString("ascii",8,12)!=="WEBP")throw new Error("IMAGE_FORMAT_INVALID");
 let o=12;
 while(o+8<=data.length){
  const kind=data.toString("ascii",o,o+4),size=data.readUInt32LE(o+4),d=o+8;if(d+size>data.length)break;
  if(kind==="VP8X"&&size>=10)return checked(1+data.readUIntLE(d+4,3),1+data.readUIntLE(d+7,3));
  if(kind==="VP8 "&&size>=10&&data[d+3]===0x9d&&data[d+4]===1&&data[d+5]===0x2a)return checked(data.readUInt16LE(d+6)&0x3fff,data.readUInt16LE(d+8)&0x3fff);
  if(kind==="VP8L"&&size>=5&&data[d]===0x2f){const a=data[d+1]??0,b=data[d+2]??0,c=data[d+3]??0,e=data[d+4]??0;return checked(1+((b&0x3f)<<8|a),1+((e&0x0f)<<10|c<<2|(b&0xc0)>>6));}
  o=d+size+(size%2);
 }
 throw new Error("IMAGE_DIMENSIONS_UNSUPPORTED");
}
export function parseAgentImageDimensions(bytes:Uint8Array|Buffer,mimeType:string):AgentImageDimensions {
 const data=Buffer.from(Uint8Array.from(bytes)),mime=mimeType.trim().toLowerCase();
 if(mime==="image/jpeg"||mime==="image/jpg"){if(data[0]!==0xff||data[1]!==0xd8)throw new Error("IMAGE_FORMAT_INVALID");return jpeg(data);}
 if(mime==="image/png")return png(data);
 if(mime==="image/webp")return webp(data);
 throw new Error("IMAGE_TYPE_NOT_SUPPORTED");
}
