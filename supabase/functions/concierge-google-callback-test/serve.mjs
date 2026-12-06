import {createHandler} from './index.mjs';
import {createStore} from './storage.mjs';
const env=name=>Deno.env.get(name);
let store;
try { store=createStore(env); } catch { /* Fail closed if isolated TEST config is missing. */ }
Deno.serve(createHandler(env,{store}));
