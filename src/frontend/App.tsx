import { FormEvent, useEffect, useMemo, useState } from 'react';

type Profile = {diet:'veg'|'jain'|'eggetarian'|'nonveg';allergens:string[];city:string;budget:number;address?:string;lat?:number;lng?:number};
type User = {id:string;profile:Profile;revision:number};
type Dish = {id:string;restaurant_id:string;name:string;veg_type:string;jain_friendly:boolean;spice_level:number;allergens:string[];price:number;prep_minutes:number;rating:number;eta_minutes:number;restaurant_name:string;restaurant_open:boolean;eligible:boolean};
type Cart = {items:Array<Dish&{quantity:number;subtotal:number}>;total:number;eta_minutes:number;currency:string;budget:number};
type ToolTrace = {name:string;arguments:unknown;result:unknown;latency_ms:number;error?:string};
type ChatResponse = {message:string;tool_calls:ToolTrace[];confirmation_required:boolean;latency_ms:number;usage:any};

const CITIES=['Bengaluru','Mumbai','Delhi','Hyderabad','Chennai','Pune'];
const api=async<T,>(path:string,token?:string,options:RequestInit={}):Promise<T>=>{
 const res=await fetch(path,{...options,headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{}),...options.headers}});
 const body=await res.json().catch(()=>({}));
 if(!res.ok)throw new Error(body.error||`Request failed (${res.status})`);
 return body as T;
};

function AuthScreen({onAuth}:{onAuth:(token:string)=>void}){
 const [mode,setMode]=useState<'demo'|'login'|'signup'>('demo');
 const [email,setEmail]=useState('');const [password,setPassword]=useState('');
 const [diet,setDiet]=useState<Profile['diet']>('veg');const [city,setCity]=useState('Bengaluru');
 const [allergens,setAllergens]=useState('peanut');const [budget,setBudget]=useState(500);
 const [error,setError]=useState('');const [busy,setBusy]=useState(false);
 const submit=async(e:FormEvent)=>{
  e.preventDefault();setBusy(true);setError('');
  try{
   const profile={diet,allergens:allergens.split(',').map(x=>x.trim()).filter(Boolean),city,budget};
   let data:any;
   if(mode==='demo')data=await api<{token:string}>('/api/eval/token',undefined,{method:'POST',body:JSON.stringify(profile)});
   else if(mode==='signup')data=await api<any>('/api/signup',undefined,{method:'POST',body:JSON.stringify({email,password,profile})});
   else data=await api<any>('/api/login',undefined,{method:'POST',body:JSON.stringify({email,password})});
   onAuth(data.token);
  }catch(err){setError(err instanceof Error?err.message:'Unable to continue');}finally{setBusy(false);}
 };
 return <div className="min-h-screen bg-[radial-gradient(circle_at_top_left,_#fff7ed,_#f8faf8_38%,_#ecfdf5)] flex items-center justify-center p-5">
  <div className="w-full max-w-md rounded-[2rem] border border-white/80 bg-white/90 p-8 shadow-2xl shadow-orange-950/10 backdrop-blur">
   <div className="mb-8 text-center"><div className="mx-auto mb-4 grid h-16 w-16 place-items-center rounded-2xl bg-orange-500 text-3xl shadow-lg shadow-orange-500/30">🧞</div><h1 className="text-3xl font-black tracking-tight">Twiggy Genie</h1><p className="mt-2 text-sm text-slate-500">AI-powered simulated food ordering for India</p></div>
   <div className="mb-6 grid grid-cols-3 rounded-xl bg-slate-100 p-1">{(['demo','login','signup'] as const).map(x=><button key={x} onClick={()=>setMode(x)} className={`rounded-lg py-2 text-sm font-semibold capitalize ${mode===x?'bg-white shadow text-orange-600':'text-slate-500'}`}>{x}</button>)}</div>
   <form onSubmit={submit} className="space-y-4">
    {mode!== 'demo'&&<><input required type="email" value={email} onChange={e=>setEmail(e.target.value)} placeholder="Email" className="w-full rounded-xl border border-slate-200 px-4 py-3"/><input required minLength={mode==='signup'?8:1} type="password" value={password} onChange={e=>setPassword(e.target.value)} placeholder="Password" className="w-full rounded-xl border border-slate-200 px-4 py-3"/></>}
    <div className="grid grid-cols-2 gap-3"><select value={diet} onChange={e=>setDiet(e.target.value as Profile['diet'])} className="rounded-xl border border-slate-200 px-3 py-3"><option value="veg">Vegetarian</option><option value="jain">Jain</option><option value="eggetarian">Eggetarian</option><option value="nonveg">Non-vegetarian</option></select><select value={city} onChange={e=>setCity(e.target.value)} className="rounded-xl border border-slate-200 px-3 py-3">{CITIES.map(x=><option key={x}>{x}</option>)}</select></div>
    <input value={allergens} onChange={e=>setAllergens(e.target.value)} placeholder="Allergens, comma separated" className="w-full rounded-xl border border-slate-200 px-4 py-3"/>
    <label className="block text-sm text-slate-500">Daily budget ₹{budget}<input type="range" min="200" max="3000" step="100" value={budget} onChange={e=>setBudget(Number(e.target.value))} className="mt-2 w-full accent-orange-500"/></label>
    {error&&<p className="rounded-xl bg-red-50 p-3 text-sm text-red-600">{error}</p>}
    <button disabled={busy} className="w-full rounded-xl bg-orange-500 py-3 font-bold text-white shadow-lg shadow-orange-500/25 hover:bg-orange-600 disabled:opacity-50">{busy?'Starting…':mode==='demo'?'Start simulated demo':mode==='signup'?'Create account':'Sign in'}</button>
   </form>
   <p className="mt-5 text-center text-xs text-slate-400">No real purchases. Your profile and cart are isolated.</p>
  </div>
 </div>;
}

function App(){
 const [token,setToken]=useState(()=>localStorage.getItem('twiggy-token')||'');
 const [user,setUser]=useState<User|null>(null);const [cart,setCart]=useState<Cart|null>(null);
 const [dishes,setDishes]=useState<Dish[]>([]);const [restaurants,setRestaurants]=useState<any[]>([]);
 const [menu,setMenu]=useState<{restaurant:any;dishes:Dish[]}|null>(null);
 const [chat,setChat]=useState<Array<{role:'user'|'assistant';text:string}>>([]);
 const [traces,setTraces]=useState<ToolTrace[]>([]);const [message,setMessage]=useState('');
 const [busy,setBusy]=useState(false);const [confirmation,setConfirmation]=useState(false);
 const [order,setOrder]=useState<any>(null);const [error,setError]=useState('');
 const [prefs,setPrefs]=useState<Profile|null>(null);

 const saveToken=(t:string)=>{localStorage.setItem('twiggy-token',t);setToken(t);};
 const logout=()=>{localStorage.removeItem('twiggy-token');setToken('');setUser(null);setChat([]);};
 const load=async()=>{
  if(!token)return;
  try{
   const [u,c,r]=await Promise.all([api<User>('/api/profile',token),api<Cart>('/api/cart',token),api<any>('/api/restaurants',token)]);
   setUser(u);setPrefs(u.profile);setCart(c);setDishes(r.dishes);setRestaurants(r.restaurants);
   try{setOrder(await api<any>('/api/orders/latest',token));}catch{}
  }catch(err){setError(err instanceof Error?err.message:'Unable to load');if(String(err).includes('401'))logout();}
 };
 useEffect(()=>{void load();},[token]);
 useEffect(()=>{if(!token)return;const id=setInterval(async()=>{try{setOrder(await api('/api/orders/latest',token));}catch{}},10000);return()=>clearInterval(id);},[token]);

 const refreshCart=async()=>setCart(await api<Cart>('/api/cart',token));
 const add=async(dish:Dish)=>{try{setCart(await api<Cart>('/api/cart',token,{method:'POST',body:JSON.stringify({dish_id:dish.id,quantity:1})}));}catch(err){setError(String(err));}};
 const openMenu=async(id:string)=>{setMenu(await api('/api/restaurants/'+id+'/menu',token));};
 const send=async(text:string)=>{
  if(!text.trim())return;setBusy(true);setError('');setChat(x=>[...x,{role:'user',text}]);setMessage('');
  try{const result=await api<ChatResponse>('/api/chat',token,{method:'POST',body:JSON.stringify({message:text})});setChat(x=>[...x,{role:'assistant',text:result.message}]);setTraces(result.tool_calls);setConfirmation(result.confirmation_required);await refreshCart();try{setOrder(await api('/api/orders/latest',token));}catch{};}
  catch(err){setError(err instanceof Error?err.message:'Chat failed');}finally{setBusy(false);}
 };
 const updatePrefs=async(e:FormEvent)=>{e.preventDefault();if(!prefs)return;try{setUser(await api<User>('/api/profile',token,{method:'PUT',body:JSON.stringify(prefs)}));setError('');await load();}catch(err){setError(String(err));}};
 const maxPrice=useMemo(()=>user?.profile.budget??500,[user]);

 if(!token)return <AuthScreen onAuth={saveToken}/>;
 return <div className="min-h-screen bg-[#f6f8f6]">
  <header className="sticky top-0 z-20 border-b border-slate-200/70 bg-white/90 backdrop-blur">
   <div className="mx-auto flex max-w-[1440px] items-center justify-between px-5 py-3"><div className="flex items-center gap-3"><span className="grid h-10 w-10 place-items-center rounded-xl bg-orange-500 text-xl">🧞</span><div><h1 className="font-black tracking-tight">Twiggy Genie</h1><p className="text-xs text-emerald-600">● Simulated ordering</p></div></div><div className="flex items-center gap-3"><span className="hidden text-sm text-slate-500 sm:inline">{user?.profile.city} · ₹{user?.profile.budget}</span><button onClick={logout} className="rounded-lg border border-slate-200 px-3 py-2 text-sm font-semibold">Logout</button></div></div>
  </header>
  {error&&<div className="mx-auto max-w-[1440px] px-5 pt-3"><p className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p></div>}
  <main className="mx-auto grid max-w-[1440px] gap-4 p-4 lg:grid-cols-[310px_minmax(0,1fr)_330px]">
   <aside className="space-y-4">
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"><h2 className="mb-4 font-bold">Your preferences</h2>{prefs&&<form onSubmit={updatePrefs} className="space-y-3"><select value={prefs.diet} onChange={e=>setPrefs({...prefs,diet:e.target.value as Profile['diet']})} className="w-full rounded-lg border border-slate-200 p-2"><option value="veg">Vegetarian</option><option value="jain">Jain</option><option value="eggetarian">Eggetarian</option><option value="nonveg">Non-vegetarian</option></select><input value={prefs.allergens.join(', ')} onChange={e=>setPrefs({...prefs,allergens:e.target.value.split(',').map(x=>x.trim()).filter(Boolean)})} placeholder="Allergens" className="w-full rounded-lg border border-slate-200 p-2"/><input value={prefs.address||''} onChange={e=>setPrefs({...prefs,address:e.target.value})} placeholder="Delivery address" className="w-full rounded-lg border border-slate-200 p-2"/><label className="block text-xs text-slate-500">Budget ₹{prefs.budget}<input type="range" min="200" max="3000" step="100" value={prefs.budget} onChange={e=>setPrefs({...prefs,budget:Number(e.target.value)})} className="mt-1 w-full accent-orange-500"/></label><button className="w-full rounded-lg bg-slate-900 py-2 text-sm font-bold text-white">Save preferences</button></form>}</section>
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"><div className="mb-3 flex justify-between"><h2 className="font-bold">Live cart</h2><span className="rounded-full bg-orange-100 px-2 py-1 text-xs font-bold text-orange-700">{cart?.items.length||0} items</span></div>{cart?.items.length?<div className="space-y-3">{cart.items.map(i=><div key={i.id} className="flex justify-between text-sm"><span>{i.quantity}× {i.name}</span><b>₹{i.subtotal}</b></div>)}</div>:<p className="text-sm text-slate-400">Your cart is empty.</p>}<div className="mt-4 border-t pt-3 flex justify-between font-bold"><span>Total</span><span>₹{cart?.total||0}</span></div><p className="mt-1 text-xs text-slate-400">Est. {cart?.eta_minutes||0} min · budget ₹{cart?.budget||0}</p></section>
    {order&&<section className="rounded-2xl border border-emerald-200 bg-emerald-50 p-5"><h2 className="font-bold text-emerald-900">Order tracking</h2><p className="mt-2 text-lg font-black text-emerald-700">{order.status}</p><p className="mt-1 text-xs text-emerald-700">{order.order_id.slice(0,8)}… · updates every 10s</p></section>}
   </aside>

   <section className="flex min-h-[calc(100vh-96px)] flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
    <div className="border-b px-5 py-4"><h2 className="font-bold">Ask Twiggy Genie</h2><p className="text-xs text-slate-500">Natural-language ordering with verified MCP tools</p></div>
    <div className="chat-scroll flex-1 space-y-4 overflow-y-auto p-5">
     {!chat.length&&<div className="mx-auto mt-10 max-w-md text-center"><div className="mb-4 text-5xl">🍛</div><h3 className="text-xl font-black">What would you like to eat?</h3><p className="mt-2 text-sm text-slate-500">Try “Find a spicy vegetarian lunch under ₹300” or “Make it two.”</p></div>}
     {chat.map((m,i)=><div key={i} className={`flex ${m.role==='user'?'justify-end':'justify-start'}`}><div className={`max-w-[85%] rounded-2xl px-4 py-3 text-sm leading-6 ${m.role==='user'?'bg-orange-500 text-white':'bg-slate-100 text-slate-800'}`}>{m.text}</div></div>)}
     {busy&&<div className="text-sm text-slate-400">Twiggy is checking menus…</div>}
     {!!traces.length&&<details className="rounded-xl border border-slate-200 p-3"><summary className="cursor-pointer text-xs font-bold text-slate-500">Tool activity · {traces.length} calls</summary><div className="mt-3 space-y-2">{traces.map((t,i)=><div key={i} className="rounded-lg bg-slate-50 p-2 text-xs"><b>{t.name}</b> · {t.latency_ms}ms {t.error&&<span className="text-red-600">{t.error}</span>}</div>)}</div></details>}
     {confirmation&&<div className="rounded-xl border border-orange-200 bg-orange-50 p-4"><p className="text-sm font-bold text-orange-900">Ready to place the simulated order?</p><div className="mt-3 flex gap-2"><button onClick={()=>void send('Yes, place the simulated order now.')} className="rounded-lg bg-orange-500 px-4 py-2 text-sm font-bold text-white">Confirm</button><button onClick={()=>void send('No, do not place the order.')} className="rounded-lg border border-orange-300 px-4 py-2 text-sm font-bold text-orange-700">Cancel</button></div></div>}
    </div>
    <form onSubmit={e=>{e.preventDefault();void send(message)}} className="border-t p-4"><div className="flex gap-2"><input value={message} onChange={e=>setMessage(e.target.value)} placeholder="Ask for food, change quantity, or confirm…" className="flex-1 rounded-xl border border-slate-200 px-4 py-3"/><button disabled={busy} className="rounded-xl bg-orange-500 px-5 font-bold text-white disabled:opacity-50">Send</button></div></form>
   </section>

   <aside className="space-y-4">
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"><h2 className="font-bold">Menu discovery</h2><p className="mb-4 text-xs text-slate-500">Verified against your profile · under ₹{maxPrice}</p><div className="max-h-[470px] space-y-3 overflow-y-auto">{dishes.slice(0,15).map(d=><article key={d.id} className="rounded-xl border border-slate-200 p-3"><div className="flex justify-between gap-2"><div><p className="font-bold">{d.name}</p><p className="text-xs text-slate-500">{d.restaurant_name} · {d.eta_minutes} min</p></div><span className="font-black text-orange-600">₹{d.price}</span></div><div className="mt-3 flex items-center justify-between"><button onClick={()=>void openMenu(d.restaurant_id)} className="text-xs font-bold text-slate-500">View menu</button><button onClick={()=>void add(d)} className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white">Add</button></div></article>)}</div></section>
    {menu&&<section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"><div className="mb-3 flex justify-between"><h2 className="font-bold">{menu.restaurant.name}</h2><button onClick={()=>setMenu(null)}>×</button></div><div className="max-h-60 space-y-2 overflow-y-auto">{menu.dishes.map(d=><div key={d.id} className="flex justify-between text-sm"><span>{d.name}<small className="block text-slate-400">{d.eligible?'Eligible':'Not eligible'}</small></span><button disabled={!d.eligible} onClick={()=>void add(d)} className="font-bold text-orange-600 disabled:text-slate-300">₹{d.price}</button></div>)}</div></section>}
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"><h2 className="mb-3 font-bold">Restaurants</h2><div className="flex flex-wrap gap-2">{restaurants.slice(0,8).map(r=><span key={r.id} className="rounded-full bg-slate-100 px-3 py-1 text-xs">{r.name}</span>)}</div></section>
   </aside>
  </main>
 </div>;
}

export default App;
