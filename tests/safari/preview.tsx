import {createRoot} from "react-dom/client";
import {useState} from "react";
import {Agenda} from "../../src/components/workspace/agenda";
function Preview(){
 const [step,go]=useState(0);
 return <main>
  <header>MA²  /  PRUEBA LOCAL</header>
  <h1>Prueba en iPhone</h1>
  <p>Datos ficticios. Sin conexión a clientes, correo, Alexa ni avisos. Al recargar se borra la prueba.</p>
  <section>
    <h2>Invitación simulada</h2>
    <p>prueba@example.test</p>
    {!step&&<button onClick={()=>go(1)}>Solicitar enlace de ejemplo</button>}
    {step===1&&<button onClick={()=>go(2)}>Simular confirmación del correo</button>}
    {step===2?<p>Historial de prueba · Pedido A · $50</p>:<p>Historial bloqueado</p>}
  </section>
  <section><h2>Agenda</h2><p>Prueba las 08:17, una serie de tres fechas y el cierre de una sola tarea.</p><Agenda/></section>
  <button onClick={()=>window.location.reload()}>Reiniciar prueba</button>
 </main>;
}
createRoot(document.getElementById("root")!).render(<Preview/>);
