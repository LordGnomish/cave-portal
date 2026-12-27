import type { RoomModeViewModel } from './presenter.ts';
export const fixtures: Record<string,RoomModeViewModel> = {
  room: {mode:'room',label:'Living room (demo)',freshness:'fresh',capabilities:[
    {id:'temperature',label:'Temperature',displayValue:'21.5 °C',availability:'measured'},
    {id:'humidity',label:'Humidity',displayValue:'45 %',availability:'estimated'},
    {id:'occupancy',label:'Occupancy',displayValue:'0',availability:'measured'},
    {id:'lighting',label:'Lighting',displayValue:null,availability:'missing'},
    {id:'air_pm25',label:'Air quality',displayValue:null,availability:'unsupported'}]},
  home: {mode:'home',label:'Home (demo)',freshness:'offline',capabilities:[
    {id:'energy',label:'Grid import',displayValue:'0 Wh',availability:'stale'},
    {id:'heat',label:'Heating',displayValue:null,availability:'contradictory'},
    {id:'occupancy',label:'Occupancy',displayValue:null,availability:'missing'}]}
};
