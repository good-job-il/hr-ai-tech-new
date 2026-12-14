import {Resolver} from 'node:dns/promises';
import {get} from 'node:https';
import {BlockList,isIP} from 'node:net';

const blocked=new BlockList();
for(const [network,bits] of [
  ['0.0.0.0',8],['10.0.0.0',8],['100.64.0.0',10],['127.0.0.0',8],
  ['169.254.0.0',16],['172.16.0.0',12],['192.0.0.0',24],['192.0.2.0',24],
  ['192.88.99.0',24],['192.168.0.0',16],['198.18.0.0',15],['198.51.100.0',24],
  ['203.0.113.0',24],['224.0.0.0',4],['240.0.0.0',4],
])blocked.addSubnet(network,bits);
blocked.addAddress('168.63.129.16');

export class JobSourceError extends Error {}
export function publicJobUrl(value){
  if(typeof value!=='string'||value.length>1800)throw new JobSourceError('invalid_url');
  let url;
  try{url=new URL(value.trim())}catch{throw new JobSourceError('invalid_url')}
  const host=url.hostname.toLowerCase();
  if(url.protocol!=='https:'||url.port||url.username||url.password||isIP(host)||
    !/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z][a-z0-9-]{1,62}$/i.test(host)||
    /\.(?:local|localhost|internal|invalid|test|example|onion|arpa)$/i.test(host)){
    throw new JobSourceError('invalid_url');
  }
  url.hash='';
  return url;
}

export function publicJobAddresses(addresses) {
  if(!addresses.length||addresses.some(address=>isIP(address)!==4||blocked.check(address)))throw new JobSourceError('invalid_url');
  return addresses;
}

function requestPage(url,address,signal){
  return new Promise((resolve,reject)=>{
    const request=get(url,{
      agent:false,signal,family:4,autoSelectFamily:false,
      // Use the checked address for the connection, while preserving TLS hostname verification.
      lookup:(_hostname,options,callback)=>options.all
        ? callback(null,[{address,family:4}]) : callback(null,address,4),
      headers:{Accept:'text/html,application/xhtml+xml','Accept-Encoding':'identity','User-Agent':'HR-AI Job Preview/1.0'},
    },response=>{
      response.on('error',reject);
      const status=response.statusCode??0;
      if([301,302,303,307,308].includes(status)&&response.headers.location){
        response.destroy();
        resolve({redirect:response.headers.location});
        return;
      }
      const type=response.headers['content-type']??'';
      if(status!==200||! /^(?:text\/html|application\/xhtml\+xml)(?:;|$)/i.test(type)||
        (response.headers['content-encoding']&&response.headers['content-encoding']!=='identity')){
        response.destroy();
        const reason=status===403?'source_denied':status===429?'source_busy':status!==200?'source_http_'+status:'source_format';
        reject(new JobSourceError(reason));
        return;
      }
      let bytes=0;
      const chunks=[];
      response.on('data',chunk=>{
        bytes+=chunk.length;
        if(bytes>1_500_000){
          response.destroy(new JobSourceError('source_unavailable'));
          return;
        }
        chunks.push(chunk);
      });
      response.on('end',()=>resolve({html:Buffer.concat(chunks).toString('utf8')}));
    });
    request.on('error',reject);
  });
}

export async function fetchPublicJobPage(value,signal){
  let url=publicJobUrl(value);
  const resolver=new Resolver({timeout:2200,tries:1});
  for(let hop=0;hop<4;hop++){
    if(signal.aborted)throw new JobSourceError('source_unavailable');
    const resolved=await resolver.resolve4(url.hostname).catch(()=>{throw new JobSourceError('source_dns');});
    const addresses=publicJobAddresses(resolved);
    const result=await requestPage(url,addresses[0],signal).catch(error=>{
      if(error instanceof JobSourceError)throw error;
      if(signal.aborted)throw new JobSourceError('source_timeout');
      if(/CERT|TLS/u.test(error?.code??''))throw new JobSourceError('source_tls');
      throw new JobSourceError('source_connection');
    });
    if(result.html!==undefined)return {html:result.html,url:url.href};
    url=publicJobUrl(new URL(result.redirect,url).href);
  }
  throw new JobSourceError('source_unavailable');
}
