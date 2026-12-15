import React from "react";
import {render,screen,fireEvent,waitFor} from "@testing-library/react";
import {expect,it,vi} from "vitest";
import ShippingValuation from "./ShippingValuation.jsx";
const api=vi.hoisted(()=>({get:vi.fn(),put:vi.fn(),post:vi.fn()}));
vi.mock("../services/api.js",()=>({default:api}));
it("shows one preset, all currencies and direct fiat fields; saving is explicit",async()=>{
  const base={unit:"sats",savedUnit:"sats",step:1000,token:"r",latest:null,stale:false,backups:[],domesticCountry:"IT",products:[],
    rows:[{zoneId:"domestic",name:"Italy",countries:["IT"],productId:null,value:"20000"},{zoneId:"all",name:"World",countries:["ALL"],productId:null,value:"0"}]};
  const fiat={...base,unit:"EUR",latest:{rate:"78000",time:Date.now(),source:"studio"},rows:[{...base.rows[0],value:"15.60"},base.rows[1]]};
  api.get.mockResolvedValueOnce({data:base}).mockResolvedValueOnce({data:fiat});
  api.put.mockResolvedValue({data:{...fiat,savedUnit:"EUR",rows:[{...fiat.rows[0],value:"20"},fiat.rows[1]]}});
  const confirm=vi.spyOn(window,"confirm").mockReturnValue(true);
  try{
    render(<ShippingValuation/>);
    const select=await screen.findByLabelText("Valuta delle spedizioni");
    expect(Array.from(select.options).map(o=>o.value)).toEqual(["sats","EUR","USD","CHF","GBP","CAD","AUD","JPY"]);
    expect(screen.getAllByRole("heading",{name:"Tariffe di spedizione"})).toHaveLength(1);
    fireEvent.change(select,{target:{value:"EUR"}});
    const input=await screen.findByLabelText("Prezzo domestico (EUR)");
    fireEvent.change(input,{target:{value:"20"}});
    expect(screen.getByText("26.000 sats")).toBeInTheDocument();
    expect(api.put).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText("Salva tariffe"));
    await waitFor(()=>expect(api.put).toHaveBeenCalledWith("/admin/valuation/shipping/preset",expect.objectContaining({
      unit:"EUR",domesticCountry:"IT",token:"r",confirm:true,zones:[
        {id:"domestic",name:"Italy",countries:["IT"],value:"20"},
        {id:"all",name:"World",countries:["ALL"],value:"0"}]})));
    expect(screen.queryByText(/Converti tutte/)).not.toBeInTheDocument();
  }finally{confirm.mockRestore();}
});
