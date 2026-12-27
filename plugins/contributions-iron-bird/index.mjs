import {definePluginEntry} from 'openclaw/plugin-sdk/plugin-entry';
import {refresh} from './feed.mjs';
const name='contributions-iron-bird';
const description='Export read-only GitHub PR receipts for an Iron Bird project';
export default definePluginEntry({id:name,name:'Contributions: Iron Bird',description,register(api){
  api.registerCli(({program})=>{
    program.command(name).description(description).command('refresh')
      .action(async()=>console.log(JSON.stringify(await refresh(api.pluginConfig??{}))));
  },{descriptors:[{name,description,hasSubcommands:true}]});
}});
