import streamlit as st
import streamlit.components.v1 as components

st.set_page_config(page_title="RPL Kelompok 2 - Canonian Camera", layout="wide")

st.title("Canonian Camera - RPL Kelompok 2")

URL = "https://rplunit042026.github.io/RPL-KELOMPOK-2/"

components.iframe(URL, height=900, scrolling=True)
st.link_button("Buka situs penuh", URL)
