// Category-specific specification schemas. No model-number inference or guessed values.
(function(root){
  "use strict";
  const groups = (key, ...fields) => ({ key, fields });
  const general = groups("Product", "Brand", "Model", "Variant", "Colour", "Warranty");
  const electrical = groups("Power and efficiency", "Power", "Energy rating", "Annual energy use", "Voltage");
  const physical = groups("Size and build", "Dimensions", "Weight", "Material");
  const cooking = groups("Cooking features", "Capacity", "Control type", "Cooking modes", "Temperature range", "Timer", "Auto shut-off");
  const cooling = groups("Cooling and storage", "Capacity", "Cooling type", "Compressor type", "Temperature range", "Defrost type", "Door configuration", "Refrigerant");
  const laundry = groups("Wash and dry", "Load type", "Wash capacity", "Dry capacity", "Spin speed", "Motor type", "Wash programs", "Steam", "Smart connectivity");
  const audio = groups("Audio and connections", "Audio channels", "Audio output", "Subwoofer", "Bluetooth", "HDMI ports", "USB ports", "Optical input", "Aux input", "Audio formats");
  const kitchen = groups("Performance", "Capacity", "Power", "Speed settings", "Control type", "Accessories", "Safety features");
  const screens = groups("Display", "Screen size", "Resolution", "Display type", "Refresh rate", "HDR formats", "Brightness", "Viewing angle");
  const types = {
    "Televisions":[screens,groups("Smart features and connectivity","Operating system","Smart connectivity","Wi-Fi","Bluetooth","HDMI ports","USB ports","HDMI eARC","Gaming features"),groups("Sound","Audio output","Audio formats"),electrical,physical],
    "Monitors":[screens,groups("Connections and ergonomics","Response time","HDMI ports","USB ports","DisplayPort","Stand adjustment"),electrical,physical],
    "Projectors":[groups("Projection","Resolution","Brightness","Projection technology","Contrast ratio","Throw ratio","Light source","Lamp life","Image size"),groups("Connectivity","HDMI ports","USB ports","Wi-Fi"),electrical,physical],
    "Microwaves":[groups("Cooking","Capacity","Microwave type","Microwave output","Input power","Grill power","Power levels","Control type","Auto menus","Defrost","Timer","Turntable size","Child lock"),physical],
    "Air fryers":[cooking,groups("Basket and convenience","Basket capacity","Drawer capacity","Basket type","Basket count","Non-stick coating","Dishwasher safe"),electrical,physical],
    "Air fryer ovens":[cooking,groups("Oven features","Rack levels","Rotisserie","Accessories"),electrical,physical],
    "Pressure cooker air fryer combos":[cooking,groups("Features","Pressure settings","Air fryer power","Non-stick coating","Safety features"),electrical,physical],
    "Pressure cookers":[cooking,groups("Features","Pressure settings","Non-stick coating","Safety features"),electrical,physical],
    "Rice cookers":[cooking,groups("Features","Keep warm","Non-stick coating","Accessories"),electrical,physical],
    "Deep fryers":[cooking,groups("Features","Basket count","Removable pot","Safety features"),electrical,physical],
    "Cookers":[groups("Hob and oven","Cooker type","Gas burners","Electric plates","Oven capacity","Oven type","Grill","Rotisserie","Ignition","Flame failure protection","Pan support","Timer"),electrical,physical],
    "Cooktops":[groups("Cooking zones","Hob type","Gas burners","Electric plates","Cooking zones","Power levels","Ignition","Flame failure protection","Pan support","Control type","Child lock","Timer"),electrical,physical],
    "Ovens":[groups("Oven features","Oven capacity","Oven type","Cooking modes","Temperature range","Control type","Grill","Rotisserie","Timer","Door glazing","Cleaning system"),electrical,physical],
    "Cooker hoods":[groups("Extraction","Hood type","Extraction rate","Speed settings","Filter type","Noise level","Control type","Lighting"),electrical,physical],
    "Refrigerators":[cooling,groups("Convenience","Shelves","Freezer capacity","Fridge capacity","Water dispenser","Ice maker","Door lock","Interior lighting"),electrical,physical],
    "Freezers":[cooling,groups("Convenience","Freezer type","Baskets","Drawers","Door lock","Interior lighting"),electrical,physical],
    "Display coolers":[cooling,groups("Storage","Shelves","Door lock","Interior lighting"),electrical,physical],
    "Wine coolers":[cooling,groups("Storage","Bottle capacity","Temperature zones","Shelves","Door lock"),electrical,physical],
    "Washing machines":[laundry,electrical,physical],
    "Washer dryers":[laundry,groups("Drying","Dryer technology","Dry programs"),electrical,physical],
    "Tumble dryers":[groups("Drying","Load type","Dry capacity","Dryer technology","Dry programs","Sensor drying","Motor type","Noise level"),electrical,physical],
    "Dishwashers":[groups("Washing","Place settings","Wash programs","Water consumption","Control type","Dryer technology","Noise level","Delay start","Child lock"),electrical,physical],
    "Water dispensers":[groups("Water and cooling","Dispenser type","Loading type","Water temperatures","Taps","Cooling type","Cooling capacity","Heating capacity","Cabinet","Child lock"),electrical,physical],
    "Water purifiers":[groups("Filtration","Filtration type","Filter stages","Capacity","Flow rate","Storage capacity"),electrical,physical],
    "Water heaters":[groups("Heating","Capacity","Temperature range","Flow rate","Safety features"),electrical,physical],
    "Air conditioners":[groups("Cooling and heating","Cooling capacity","AC type","Compressor type","Heating mode","Refrigerant","Noise level","Smart connectivity"),electrical,physical],
    "Air coolers":[groups("Cooling","Tank capacity","Airflow","Speed settings","Oscillation","Timer"),electrical,physical],
    "Fans":[groups("Air circulation","Fan type","Blade size","Blade count","Speed settings","Oscillation","Height adjustment","Remote control","Timer"),electrical,physical],
    "Room heaters":[groups("Heating","Heater type","Heat settings","Thermostat","Oscillation","Tip-over protection","Overheat protection","Timer"),electrical,physical],
    "Kettles":[groups("Heating","Capacity","Kettle type","Heating element","Boil-dry protection","Auto shut-off","Cordless","Filter"),electrical,physical],
    "Blenders":[kitchen,groups("Jar and blades","Jar material","Pulse function","Blade material","Grinder","Safety lock"),physical],
    "Juicers":[kitchen,groups("Juicing","Juicer type","Juice capacity","Pulp capacity","Feed chute"),physical],
    "Mixers":[kitchen,groups("Mixing","Mixer type","Bowl capacity","Bowl material","Turbo","Dough hooks"),physical],
    "Food processors":[kitchen,physical],
    "Choppers":[kitchen,physical],
    "Grinders":[kitchen,physical],
    "Ugali makers":[cooking,electrical,physical],
    "Breakfast makers":[cooking,electrical,physical],
    "Coffee makers":[groups("Brewing","Capacity","Coffee maker type","Cup capacity","Pump pressure","Keep warm","Auto shut-off","Filter"),electrical,physical],
    "Toasters":[groups("Toasting","Slice capacity","Browning settings","Defrost","Reheat","Crumb tray"),electrical,physical],
    "Sandwich makers":[groups("Cooking","Slice capacity","Plate type","Non-stick coating","Temperature control","Safety lock"),electrical,physical],
    "Irons":[groups("Ironing","Iron type","Soleplate","Tank capacity","Steam output","Steam boost","Temperature range","Auto shut-off","Anti-drip"),electrical,physical],
    "Garment steamers":[groups("Steaming","Tank capacity","Steam output","Heat-up time","Soleplate","Auto shut-off"),electrical,physical],
    "Vacuum cleaners":[groups("Cleaning","Vacuum type","Dust capacity","Suction power","Filter type","Cord length","Accessories"),electrical,physical],
    "Soundbars":[audio,physical], "Home audio systems":[audio,physical],
    "Headphones":[groups("Audio","Headphone type","Bluetooth","Noise cancellation","Battery life","Charging time","Microphone"),physical],
    "Printers":[groups("Printing","Print technology","Colour printing","Print speed","Print resolution","Paper size","Duplex printing","Scanner","Wi-Fi","USB ports"),physical],
    "Scanners":[groups("Scanning","Scan resolution","Scan speed","Paper size","USB ports","Duplex scanning"),physical],
    "Phones":[screens,groups("Performance","Operating system","Processor","RAM","Storage","Battery capacity","Rear camera","Front camera","Network"),physical],
    "Tablets":[screens,groups("Performance","Operating system","Processor","RAM","Storage","Battery capacity","Network"),physical],
    "Laptops":[screens,groups("Performance","Processor","RAM","Storage","Graphics","Operating system","Battery life","HDMI ports","USB ports"),physical],
    "Desktop computers":[groups("Performance","Processor","RAM","Storage","Graphics","Operating system","HDMI ports","USB ports"),physical],
    "TV stands":[groups("Compatibility","Compatible screen sizes","VESA mount","Maximum load","Mount type","Tilt","Swivel","Height adjustment"),physical],
    "Chargers":[groups("Charging","Power","USB ports","Charging protocols","Cable length","Safety features"),physical],
    "Power banks":[groups("Charging","Battery capacity","Power","USB ports","Charging protocols"),physical],
    "Extension sockets":[groups("Electrical","Socket count","USB ports","Power","Cord length","Maximum current","Surge protection"),physical],
    "Voltage protectors":[groups("Protection","Maximum current","Voltage range","Delay time","Safety features"),physical],
    "Solar panels":[groups("Generation","Power","Panel type","Efficiency","Voltage","Maximum current"),physical],
    "Cookware":[groups("Cookware","Diameter","Capacity","Material","Non-stick coating","Lid","Induction compatible"),physical],
    "Scales":[groups("Measurement","Maximum load","Measurement type","Accuracy","Display type","Units"),physical],
    "Hair dryers":[groups("Styling","Heat settings","Speed settings","Cool shot","Accessories","Overheat protection"),electrical,physical],
    "Hair straighteners":[groups("Styling","Plate material","Temperature range","Heat settings","Auto shut-off"),electrical,physical],
    "Hand dryers":[groups("Drying","Drying time","Control type","Noise level"),electrical,physical],
    "Ice makers":[groups("Ice production","Tank capacity","Ice production","Ice size","Cycle time"),electrical,physical],
    "Insect killers":[groups("Performance","Coverage area","Power","Safety features"),physical],
    "Bins":[groups("Features","Capacity","Lid type","Material"),physical],
    "Ironing boards":[groups("Features","Board size","Height adjustment","Material"),physical],
    "Drying racks":[groups("Features","Drying length","Maximum load","Material"),physical],
    "Bread boxes":[groups("Storage","Capacity","Material","Lid type"),physical],
    "Massagers":[groups("Features","Massage type","Speed settings","Power"),physical],
    "Mattresses":[groups("Comfort","Mattress size","Thickness","Material","Firmness"),physical],
    "Sofas":[groups("Seating","Seating capacity","Material","Configuration"),physical],
    "Chairs":[groups("Seating","Material","Maximum load","Height adjustment"),physical],
    "Beds":[groups("Size","Bed size","Material","Storage"),physical],
    "Tyres":[groups("Fitment","Tyre size","Load index","Speed rating","Tyre type"),physical],
  };
  const schema = type => [general,...(types[type]||[groups("Specifications","Capacity","Power"),physical])];
  const api = {schema, types};
  if(typeof module !== "undefined" && module.exports) module.exports=api;
  else root.Store254ComparisonTemplates=api;
})(typeof window !== "undefined" ? window : globalThis);
