import { UiText as LabelI18n } from "@/components/language";
import type { ComponentProps } from 'react';
import '@/app/module-date-input.css';

export default function ModuleDateInput({value, ...props}: Omit<ComponentProps<'input'>, 'type' | 'value'> & {value: string}) {
 return <span className="module-date-input" data-empty={!value}>
  <input type="date" value={value} {...props}/>
  {!value && <span className="module-date-placeholder" aria-hidden="true"><LabelI18n text={"选择日期"}/></span>}
 </span>;
}
