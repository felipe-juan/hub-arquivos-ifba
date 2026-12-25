"use strict";
const prefGet=(k,f=null)=>{try{const v=localStorage.getItem(k);return v===null?f:v}catch{return f}};
const prefSet=(k,v)=>{try{localStorage.setItem(k,v)}catch{}};
const prefRemove=k=>{try{localStorage.removeItem(k)}catch{}};
const prefGetJson=(k,f=null)=>{try{const r=localStorage.getItem(k);return r?JSON.parse(r):f}catch{return f}};
const prefSetJson=(k,v)=>{try{localStorage.setItem(k,JSON.stringify(v))}catch{}};
