import React from "react";
import {render,fireEvent,screen,renderHook,act} from "@testing-library/react";
import {expect,it,vi} from "vitest";
import {CollectivePricing,Simulator,useValuation} from "./Valuation.jsx";
import PriceNotice from "../components/PriceNotice.jsx";

it("keeps valuation out of ordinary editing and distinguishes new and existing works",()=>{
  const initial={priceSats:123456,valuation:{config:{enabled:true,mode:"dynamic",artist:true,coefficient:"6",currency:"EUR",step:1000},
    latest:{rate:"78000"}}};
  const {result,rerender}=renderHook(p=>useValuation(p,50,40,123456),{initialProps:initial});
  expect(result.current.price).toBe(693000);
  act(()=>result.current.change({amount:"585.00"}));
  expect(result.current.price).toBe(750000);
  act(()=>result.current.change({override:"7.5"}));
  expect(result.current.suggested).toBe("675.00");
  expect(result.current.price).toBe(750000);
  act(()=>result.current.change({mode:"hybrid",base:750001}));
  expect(result.current.price).toBe(750001);
  act(()=>result.current.change({mode:"fixed"}));
  expect(result.current.price).toBe(123456);
  rerender({id:"old",priceSats:123456});
  const old=renderHook(()=>useValuation({...initial,id:"old"},50,40,123456));
  expect(old.result.current.price).toBe(123456);
  const disabled=renderHook(()=>useValuation({id:"old"},50,40,123456));
  expect(disabled.result.current.payload).toBeUndefined();
});

it("shows the gallery minimum, flags impossible costs and requests explicit acceptance",()=>{
  let accepted=false;
  render(<><Simulator currency="EUR"/><PriceNotice changes={[{title:"Test",old:100,price:101}]}
    acceptPrices={()=>{accepted=true;}} tx={en=>en}/></>);
  expect(screen.getByText(/942,41 EUR/)).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText("Commissione %"),{target:{value:"90"}});
  expect(screen.getByText(/inferiore al 100/)).toBeInTheDocument();
  expect(accepted).toBe(false);
  fireEvent.click(screen.getByText("Accept new prices"));
  expect(accepted).toBe(true);
});

it("shows automatic works after conversion and separates revaluation from quote-only updates",()=>{
  const run=vi.fn();
  const confirm=vi.spyOn(window,"confirm").mockReturnValue(true);
  const state={config:{mode:"dynamic",artist:true,currency:"EUR",step:1000},latest:{rate:"78000"},revision:"r",stale:false,
    allRows:[
      {id:"a",title:"Demo 01",token:"a",mode:"dynamic",amount:"585.00",priceSats:750000,current:"585.00",suggested:"540.00"},
      {id:"b",title:"Demo 02",token:"b",mode:"hybrid",base:800000,amount:"540.00",priceSats:800000,current:"624.00",suggested:"600.00"},
      {id:"c",title:"Demo 03",token:"c",mode:"fixed",priceSats:20000,current:"15.60",suggested:"600.00"}
    ]};
  try {
    render(<CollectivePricing state={state} run={run}/>);
    expect(screen.getByText("Demo 01")).toBeInTheDocument();
    fireEvent.click(screen.getByText("Rivaluta tutte le opere"));
    expect(screen.getAllByLabelText("Valore · EUR").map(input=>input.value)).toEqual(["540.00","600.00","600.00"]);
    expect(run).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText("Conferma nuovi prezzi · 3"));
    expect(run).toHaveBeenLastCalledWith("convert",expect.objectContaining({operation:"manage",rows:[
      {id:"a",token:"a",amount:"540.00",priceSats:693000},
      {id:"b",token:"b",amount:"600.00",priceSats:800000},
      {id:"c",token:"c",amount:"600.00",priceSats:770000}]}));
    fireEvent.click(screen.getByText("Aggiorna tutti i prezzi in sats"));
    expect(screen.getAllByLabelText("Valore · EUR").map(input=>input.value)).toEqual(["585.00","540.00","15.60"]);
    expect(screen.getByLabelText("Demo 03")).toBeDisabled();
    fireEvent.click(screen.getByText("Conferma nuovi prezzi · 2"));
    expect(run).toHaveBeenLastCalledWith("convert",expect.objectContaining({operation:"rate",rows:[
      {id:"a",token:"a",amount:"585.00",priceSats:750000},
      {id:"b",token:"b",amount:"540.00",priceSats:800000}]}));
  } finally {confirm.mockRestore();}
});
