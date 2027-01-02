import React from 'react';
import { Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { AppText } from '@/components/ui/AppText';
import { useTheme } from '@/src/theme/ThemeProvider';

export type OrdersTabItem<T extends string> = {key:T;label:string;count?:number|null};
export function OrdersUnderlineTabs<T extends string>({items,value,onChange,style,testID}:{
  items:ReadonlyArray<OrdersTabItem<T>>;value:T;onChange:(key:T)=>void;
  style?:StyleProp<ViewStyle>;testID:string;
}) {
  const {theme}=useTheme();
  return <View testID={testID} accessibilityRole="tablist" style={[styles.rail,{borderBottomColor:theme.colors.border},style]}>
    {items.map(item=>{
      const selected=value===item.key;
      return <Pressable key={item.key} testID={testID+'-'+item.key} accessibilityRole="tab"
        accessibilityLabel={item.count!=null?`${item.label}, ${item.count}`:item.label}
        accessibilityState={{selected}} onPress={()=>onChange(item.key)}
        style={({pressed})=>[styles.tab,{borderBottomColor:selected?theme.colors.text:'transparent'},pressed&&styles.pressed]}>
        <AppText variant="captionBold" tone={selected?'default':'secondary'} style={styles.label}>{item.label}</AppText>
        {item.count!==undefined?<AppText variant="small" tone="muted">{item.count??'–'}</AppText>:null}
      </Pressable>;
    })}
  </View>;
}
const styles=StyleSheet.create({
  rail:{flexDirection:'row',borderBottomWidth:2},
  tab:{flex:1,minWidth:0,minHeight:44,borderBottomWidth:2,justifyContent:'center',alignItems:'center',paddingVertical:6,paddingHorizontal:2},
  label:{textAlign:'center'},
  pressed:{opacity:0.75},
});
